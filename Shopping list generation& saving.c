/*
 * FridgeFlow - UC-07 Check Multi-Dish Stock and UC-08 Generate Shopping List
 *
 *   UC-07  aggregate the ingredient requirements of several selected dishes
 *           per ingredient name and unit, compare the aggregate with the
 *           usable stock, report coverage and shortage.
 *   UC-08  re-read the usable stock, recalculate the shortages, consolidate
 *           the items, save the list and display it.
 *
 * Hard rules implemented here:
 *   RULE-1  aggregate and compare only when BOTH ingredient name and unit match
 *   RULE-2  a unit mismatch is reported for manual confirmation, never converted
 *   RULE-3  expired records stay visible but never count as usable stock
 *   RULE-4  the list contains positive shortages only, each item once
 *   RULE-5  the stock is re-read and the shortages recalculated before generating
 *   RULE-6  no shortage means no list: nothing is written, only a message
 *   RULE-7  a save failure is reported and the previous valid list is preserved
 *   RULE-8  the expiring-soon threshold defaults to three days (DR-6)
 *
 */

#include <errno.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define MAX_STOCK_RECORDS   64
#define MAX_LIST_ITEMS      64
#define MAX_DISH_REQS        8
#define MAX_DISHES          16
#define NAME_LEN            32
#define UNIT_LEN            16
#define PATH_LEN           512

/* DR-6: the default expiring-soon threshold is three days. */
#define DEFAULT_EXPIRY_THRESHOLD_DAYS 3
#define QTY_EPS 1e-9

typedef struct {
    char   name[NAME_LEN];
    double qty;
    char   unit[UNIT_LEN];
    int    days_left;             
} StockRecord;

typedef struct {
    StockRecord rec[MAX_STOCK_RECORDS];
    int         count;
} Inventory;

typedef struct {
    char   name[NAME_LEN];
    double qty;
    char   unit[UNIT_LEN];
} Requirement;

typedef struct {
    char        name[48];
    Requirement req[MAX_DISH_REQS];
    int         req_count;
} Dish;

typedef struct {
    char   name[NAME_LEN];
    char   unit[UNIT_LEN];
    double demand;                 
} Aggregated;

typedef struct {
    char   name[NAME_LEN];
    char   unit[UNIT_LEN];
    double demand;
    double available;             
    double shortage;              
} CheckItem;

typedef struct {
    CheckItem item[MAX_LIST_ITEMS];
    int       count;
} CheckResult;

typedef struct {
    char   name[NAME_LEN];
    char   unit[UNIT_LEN];
    double qty;                   
} ListItem;

typedef struct {
    ListItem item[MAX_LIST_ITEMS];
    int      count;
} ShoppingList;

typedef struct {
    char name[NAME_LEN];
    char reason[160];
} ManualItem;

typedef struct {
    ManualItem item[MAX_LIST_ITEMS];
    int        count;
} ManualList;

/* small helpers                                                       */

static void trim_newline(char *s)
{
    size_t n = strlen(s);
    while (n > 0 && (s[n - 1] == '\n' || s[n - 1] == '\r')) {
        s[--n] = '\0';
    }
}

static int is_expired(int days_left)
{
    return days_left < 0;
}

static const char *expiry_label(int days_left)
{
    if (days_left < 0) {
        return "EXPIRED";
    }
    if (days_left <= DEFAULT_EXPIRY_THRESHOLD_DAYS) {  /* RULE-8 */
        return "EXPIRING SOON";
    }
    return "NORMAL";
}

static void print_rule(const char *text)
{
    printf("    %s\n", text);
}

/* inventory store                                                     */

static int load_inventory(const char *path, Inventory *inv)
{
    FILE *f = fopen(path, "r");
    char  line[256];

    if (f == NULL) {
        fprintf(stderr, "[error] cannot open inventory file %s (%s)\n",
                path, strerror(errno));
        return -1;
    }

    inv->count = 0;
    while (fgets(line, sizeof line, f) != NULL) {
        char   name[NAME_LEN];
        char   unit[UNIT_LEN];
        double qty  = 0.0;
        int    days = 0;

        trim_newline(line);
        if (line[0] == '\0' || line[0] == '#') {
            continue;
        }
        if (sscanf(line, "%31[^|]|%lf|%15[^|]|%d", name, &qty, unit, &days) != 4) {
            fprintf(stderr, "[warn] malformed inventory line skipped: %s\n", line);
            continue;
        }
        if (inv->count >= MAX_STOCK_RECORDS) {
            fprintf(stderr, "[warn] inventory capacity reached, rest ignored\n");
            break;
        }
        snprintf(inv->rec[inv->count].name, NAME_LEN, "%s", name);
        inv->rec[inv->count].qty       = qty;
        snprintf(inv->rec[inv->count].unit, UNIT_LEN, "%s", unit);
        inv->rec[inv->count].days_left = days;
        inv->count++;
    }
    fclose(f);
    return inv->count;
}

static void print_inventory(const char *title, const Inventory *inv)
{
    int i;

    printf("\n%s\n", title);
    printf("    %-12s %8s  %-8s %10s  %s\n", "ingredient", "qty", "unit",
           "days_left", "status");
    for (i = 0; i < inv->count; i++) {
        const StockRecord *r = &inv->rec[i];
        printf("    %-12s %8g  %-8s %10d  %s\n", r->name, r->qty, r->unit,
               r->days_left, expiry_label(r->days_left));
    }
    printf("    (%d record(s); EXPIRED rows stay visible but are never usable stock)\n",
           inv->count);
}

/* RULE-3: sum only non-expired records that match name and unit. */
static double usable_quantity(const Inventory *inv, const char *name,
                              const char *unit)
{
    double total = 0.0;
    int    i;

    for (i = 0; i < inv->count; i++) {
        const StockRecord *r = &inv->rec[i];
        if (strcmp(r->name, name) != 0 || strcmp(r->unit, unit) != 0) {
            continue;
        }
        if (is_expired(r->days_left)) {
            continue;                       
        }
        total += r->qty;
    }
    return total;
}

static int stock_has_other_unit(const Inventory *inv, const char *name,
                                const char *unit)
{
    int i;

    for (i = 0; i < inv->count; i++) {
        if (strcmp(inv->rec[i].name, name) == 0 &&
            strcmp(inv->rec[i].unit, unit) != 0) {
            return 1;
        }
    }
    return 0;
}

/* manual-confirmation list (RULE-2)                                   */

static int manual_contains(const ManualList *man, const char *name)
{
    int i;

    for (i = 0; i < man->count; i++) {
        if (strcmp(man->item[i].name, name) == 0) {
            return 1;
        }
    }
    return 0;
}

static void manual_add(ManualList *man, const char *name, const char *reason)
{
    int i;

    for (i = 0; i < man->count; i++) {
        if (strcmp(man->item[i].name, name) == 0) {
            return;                          /* one entry per ingredient */
        }
    }
    if (man->count >= MAX_LIST_ITEMS) {
        return;
    }
    snprintf(man->item[man->count].name, NAME_LEN, "%s", name);
    snprintf(man->item[man->count].reason, sizeof man->item[man->count].reason,
             "%s", reason);
    man->count++;
}

static void print_manual(const ManualList *man)
{
    int i;

    if (man->count == 0) {
        return;
    }
    printf("    [manual confirmation required] %d item(s), excluded from the automatic check:\n",
           man->count);
    for (i = 0; i < man->count; i++) {
        printf("      - %s: %s\n", man->item[i].name, man->item[i].reason);
    }
}

/* UC-07 step 1: aggregate the requirement of the selected dishes      */

static Aggregated *aggregated_find(Aggregated *agg, int count, const char *name,
                                   const char *unit)
{
    int i;

    for (i = 0; i < count; i++) {
        if (strcmp(agg[i].name, name) == 0 && strcmp(agg[i].unit, unit) == 0) {
            return &agg[i];
        }
    }
    return NULL;
}

/* RULE-1: a requirement is summed only into the bucket of the same name and
 * inside the selection, the ingredient is flagged instead of being summed. */
static void aggregate_requirements(const Dish *dishes, int dish_count,
                                   Aggregated *agg, int *agg_count,
                                   ManualList *man)
{
    int i, j, a, b;

    *agg_count = 0;

    for (i = 0; i < dish_count; i++) {
        for (a = 0; a < dishes[i].req_count; a++) {
            const Requirement *ra = &dishes[i].req[a];

            for (j = 0; j < dish_count; j++) {
                for (b = 0; b < dishes[j].req_count; b++) {
                    const Requirement *rb = &dishes[j].req[b];
                    char               reason[160];

                    if (strcmp(ra->name, rb->name) != 0 ||
                        strcmp(ra->unit, rb->unit) == 0) {
                        continue;
                    }
                    snprintf(reason, sizeof reason,
                             "selected dishes ask for it in %s and in %s; "
                             "no automatic conversion is performed",
                             ra->unit, rb->unit);
                    manual_add(man, ra->name, reason);
                }
            }
        }
    }

    for (i = 0; i < dish_count; i++) {
        for (a = 0; a < dishes[i].req_count; a++) {
            const Requirement *r = &dishes[i].req[a];
            Aggregated        *slot;

            if (manual_contains(man, r->name)) {
                continue;                   
            }
            slot = aggregated_find(agg, *agg_count, r->name, r->unit);
            if (slot == NULL) {
                if (*agg_count >= MAX_LIST_ITEMS) {
                    continue;
                }
                slot = &agg[(*agg_count)++];
                snprintf(slot->name, NAME_LEN, "%s", r->name);
                snprintf(slot->unit, UNIT_LEN, "%s", r->unit);
                slot->demand = 0.0;
            }
            slot->demand += r->qty;
        }
    }
}

/* UC-07 step 2: compare the aggregate with the usable stock          */

static void compare_with_stock(const Inventory *inv, const Aggregated *agg,
                               int agg_count, ManualList *man,
                               CheckResult *result)
{
    int i;

    result->count = 0;
    for (i = 0; i < agg_count; i++) {
        CheckItem *item;
        char       reason[160];

        if (manual_contains(man, agg[i].name)) {
            continue;
        }
        /* RULE-2: the stock holds this ingredient in another unit; the
         * comparison would need a conversion, so it is flagged instead. */
        if (stock_has_other_unit(inv, agg[i].name, agg[i].unit)) {
            snprintf(reason, sizeof reason,
                     "stock holds %s in a different unit than %s; "
                     "manual confirmation required",
                     agg[i].name, agg[i].unit);
            manual_add(man, agg[i].name, reason);
            continue;
        }
        if (result->count >= MAX_LIST_ITEMS) {
            break;
        }
        item = &result->item[result->count++];
        snprintf(item->name, NAME_LEN, "%s", agg[i].name);
        snprintf(item->unit, UNIT_LEN, "%s", agg[i].unit);
        item->demand    = agg[i].demand;
        item->available = usable_quantity(inv, agg[i].name, agg[i].unit);
        item->shortage  = item->demand - item->available;
        if (item->shortage < 0.0) {
            item->shortage = 0.0;
        }
    }
}

static void print_check_result(const CheckResult *result)
{
    int i, short_count = 0;

    printf("    %-12s %10s %10s %10s  %s\n", "ingredient", "demand",
           "available", "shortage", "outcome");
    for (i = 0; i < result->count; i++) {
        const CheckItem *it = &result->item[i];
        printf("    %-12s %10g %10g %10g  %s\n", it->name, it->demand,
               it->available, it->shortage,
               it->shortage > 0.0 ? "SHORT" : "covered");
        if (it->shortage > 0.0) {
            short_count++;
        }
    }
    if (result->count == 0) {
        printf("    (no item could be compared automatically)\n");
    }
    printf("    -> %s\n", short_count == 0 ? "all requirements covered"
                                           : "shortage on one or more items");
}

/* UC-08: generate the list                                            */

/* RULE-4: only positive shortages are copied, and an ingredient name + unit
 * pair appears at most once in the list. */
static void build_shopping_list(const CheckResult *result, ShoppingList *list)
{
    int i, j;

    list->count = 0;
    for (i = 0; i < result->count; i++) {
        const CheckItem *it = &result->item[i];
        ListItem        *slot = NULL;

        if (it->shortage <= QTY_EPS) {
            continue;                       
        }
        for (j = 0; j < list->count; j++) {
            if (strcmp(list->item[j].name, it->name) == 0 &&
                strcmp(list->item[j].unit, it->unit) == 0) {
                slot = &list->item[j];
                break;
            }
        }
        if (slot == NULL) {
            if (list->count >= MAX_LIST_ITEMS) {
                break;
            }
            slot = &list->item[list->count++];
            snprintf(slot->name, NAME_LEN, "%s", it->name);
            snprintf(slot->unit, UNIT_LEN, "%s", it->unit);
            slot->qty = 0.0;
        }
        slot->qty += it->shortage;          
    }
}

static void print_shopping_list(const ShoppingList *list, const char *label)
{
    int i;

    printf("    %s\n", label);
    if (list->count == 0) {
        printf("      (empty)\n");
        return;
    }
    for (i = 0; i < list->count; i++) {
        printf("      %d. buy %g %s of %s\n", i + 1, list->item[i].qty,
               list->item[i].unit, list->item[i].name);
    }
}

/* RULE-7: the list is written to a temporary file first and only then renamed
 * byte-for-byte intact.  RULE-6: an empty list is never written. */
static int save_shopping_list(const char *path, const ShoppingList *list)
{
    char  tmp[PATH_LEN];
    FILE *f;
    int   i;

    if (list->count == 0) {
        printf("    [save] skipped: nothing needs to be bought, "
               "no empty list is created\n");
        return 0;
    }

    snprintf(tmp, sizeof tmp, "%s.tmp", path);
    f = fopen(tmp, "w");
    if (f == NULL) {
        fprintf(stderr,
                "[error] shopping list not saved: cannot open %s (%s); "
                "the previous valid list is left untouched\n",
                tmp, strerror(errno));
        return -1;
    }
    fprintf(f, "# FridgeFlow shopping list (UC-08) - positive shortages only, "
               "one line per ingredient and unit\n");
    for (i = 0; i < list->count; i++) {
        fprintf(f, "%s|%g|%s\n", list->item[i].name, list->item[i].qty,
                list->item[i].unit);
    }
    if (fclose(f) != 0) {
        fprintf(stderr,
                "[error] shopping list not saved: %s; "
                "the previous valid list is left untouched\n", strerror(errno));
        remove(tmp);
        return -1;
    }
    if (rename(tmp, path) != 0) {
        fprintf(stderr,
                "[error] shopping list not saved: %s; "
                "the previous valid list is left untouched\n", strerror(errno));
        remove(tmp);
        return -1;
    }
    printf("    [save] %d item(s) written to %s\n", list->count, path);
    return list->count;
}

static void print_file(const char *path)
{
    FILE *f = fopen(path, "r");
    char  line[256];

    printf("    --- content of %s ---\n", path);
    if (f == NULL) {
        printf("      (file not readable)\n");
        return;
    }
    while (fgets(line, sizeof line, f) != NULL) {
        printf("      %s", line);
    }
    fclose(f);
    printf("    --- end of file ---\n");
}

/* RULE-5: the stock is read again from the store and the shortages are
 * recalculated value is the one that is used. */
static void report_recalculation_difference(const CheckResult *checked,
                                            const CheckResult *fresh)
{
    int i, j, found;

    for (i = 0; i < fresh->count; i++) {
        const CheckItem *f = &fresh->item[i];

        found = 0;
        for (j = 0; j < checked->count; j++) {
            const CheckItem *c = &checked->item[j];

            if (strcmp(c->name, f->name) != 0 ||
                strcmp(c->unit, f->unit) != 0) {
                continue;
            }
            found = 1;
            if (fabs(c->shortage - f->shortage) > QTY_EPS) {
                printf("    [recalc] %s: stock-check view showed %g, "
                       "recalculated %g -> the recalculated value is used\n",
                       f->name, c->shortage, f->shortage);
            }
        }
        if (!found && f->shortage > QTY_EPS) {
            printf("    [recalc] %s is short by %g although the earlier check "
                   "did not list it\n", f->name, f->shortage);
        }
    }
    for (j = 0; j < checked->count; j++) {
        const CheckItem *c = &checked->item[j];
        int              still = 0;

        for (i = 0; i < fresh->count; i++) {
            if (strcmp(fresh->item[i].name, c->name) == 0 &&
                strcmp(fresh->item[i].unit, c->unit) == 0) {
                still = 1;
                break;
            }
        }
        if (!still && c->shortage > QTY_EPS) {
            printf("    [recalc] %s no longer appears in the recalculated "
                   "result; the difference is reported\n", c->name);
        }
    }
}

static int generate_shopping_list(const char *inventory_path,
                                 const char *list_path, const Dish *dishes,
                                 int dish_count, const CheckResult *checked_view,
                                 ShoppingList *out_list)
{
    Inventory  inv;
    Aggregated agg[MAX_LIST_ITEMS];
    ManualList man;
    CheckResult fresh;
    int        agg_count = 0;

    printf("\n  UC-08 Generate Shopping List\n");

    /* RULE-5: fresh read of the store, not the result kept from UC-07. */
    if (load_inventory(inventory_path, &inv) < 0) {
        fprintf(stderr, "    [error] generation aborted: inventory unreadable\n");
        return -1;
    }
    printf("    step 1  re-read %d inventory record(s) at generation time\n",
           inv.count);

    man.count = 0;
    aggregate_requirements(dishes, dish_count, agg, &agg_count, &man);
    compare_with_stock(&inv, agg, agg_count, &man, &fresh);
    print_check_result(&fresh);
    print_manual(&man);

    if (checked_view != NULL) {
        report_recalculation_difference(checked_view, &fresh);
    }

    build_shopping_list(&fresh, out_list);

    /* RULE-6: when nothing is short the function reports it and stops before
     * touching the file; RULE-7 keeps the previous list if the save fails. */
    if (out_list->count == 0) {
        printf("    [result] no item is missing: nothing needs to be bought, "
               "the previous list file is left unchanged\n");
        return 0;
    }
    print_shopping_list(out_list, "consolidated shopping list:");
    return save_shopping_list(list_path, out_list);
}

static void write_demo_inventory(const char *path, const char *egg_line_1,
                                 const char *egg_line_2)
{
    FILE *f = fopen(path, "w");

    if (f == NULL) {
        fprintf(stderr, "[error] cannot write %s (%s)\n", path, strerror(errno));
        return;
    }
    fprintf(f, "# ingredient|quantity|unit|days_left   (negative days_left means expired)\n");
    fprintf(f, "%s\n", egg_line_1);
    if (egg_line_2 != NULL) {
        fprintf(f, "%s\n", egg_line_2);
    }
    fprintf(f, "Milk|1|litre|2\n");           
    fprintf(f, "Tomato|6|pieces|10\n");
    fclose(f);
}

static void run_check(const char *title, const Inventory *inv,
                      const Dish *dishes, int dish_count, CheckResult *result,
                      ManualList *man)
{
    Aggregated agg[MAX_LIST_ITEMS];
    int        agg_count = 0;

    printf("\n  UC-07 Check Multi-Dish Stock - %s\n", title);

    man->count = 0;
    aggregate_requirements(dishes, dish_count, agg, &agg_count, man);
    printf("    step 1  aggregated %d ingredient bucket(s) from %d dish(es)\n",
           agg_count, dish_count);
    compare_with_stock(inv, agg, agg_count, man, result);
    printf("    step 2  compared with usable stock\n");
    print_check_result(result);
    print_manual(man);
}

int main(int argc, char **argv)
{
    const char  *inv_path  = (argc > 1) ? argv[1] : "inventory.txt";
    const char  *list_path = (argc > 2) ? argv[2] : "shopping_list.txt";
    char        bad_path[PATH_LEN];
    Inventory   inv;
    CheckResult check1;     
    CheckResult checkDemo;   
    ManualList  man;
    ShoppingList list;

    Dish scrambled = {"Scrambled Eggs", {{"Egg", 3.0, "pieces"}}, 1};
    Dish omelette  = {"Omelette",       {{"Egg", 3.0, "pieces"}}, 1};
    Dish twoEggs[2];
    Dish eggOnly[1];
    Dish salad[1];
    Dish mixed[2];

    setvbuf(stdout, NULL, _IOLBF, 0);

    printf("=============================================================\n");
    printf(" FridgeFlow - UC-07 Check Multi-Dish Stock / UC-08 Shopping List\n");
    printf(" C implementation of the Task 3 requirements analysis\n");
    printf("=============================================================\n");
    printf("inventory store : %s\n", inv_path);
    printf("shopping list   : %s\n", list_path);

    write_demo_inventory(inv_path, "Egg|4|pieces|5", "Egg|2|pieces|-1");

    if (load_inventory(inv_path, &inv) < 0) {
        return 1;
    }
    print_inventory("Inventory at start (FR-1 records, FR-2 statuses):", &inv);

    /* ---- Scenario 1: the built-in two-dish egg case ------------------ */
    twoEggs[0] = scrambled;
    twoEggs[1] = omelette;
    run_check("two dishes, 3 eggs each, 4 eggs usable", &inv, twoEggs, 2,
              &checkDemo, &man);
    check1 = checkDemo;

    /* ---- Scenario 2: generate and save the list --------------------- */
    generate_shopping_list(inv_path, list_path, twoEggs, 2, &checkDemo, &list);
    print_file(list_path);

    /* ---- Scenario 3: nothing is short, so no empty list ------------- */
    salad[0] = (Dish){"Tomato Salad", {{"Tomato", 2.0, "pieces"}}, 1};
    run_check("one dish that the stock covers completely", &inv, salad, 1,
              &check1, &man);
    generate_shopping_list(inv_path, list_path, salad, 1, &check1, &list);
    print_file(list_path);

    /* ---- Scenario 4: unit mismatch, manual confirmation ------------- */
    mixed[0] = scrambled;
    mixed[1] = (Dish){"Milk Custard", {{"Milk", 200.0, "ml"}}, 1};
    run_check("eggs plus a dish whose milk is required in ml", &inv, mixed, 2,
              &check1, &man);

    /* ---- Scenario 5: every egg record is expired -------------------- */
    write_demo_inventory(inv_path, "Egg|3|pieces|-1", "Egg|2|pieces|-2");
    if (load_inventory(inv_path, &inv) < 0) {
        return 1;
    }
    print_inventory("Inventory with two expired egg records:", &inv);
    run_check("two dishes, 3 eggs each, all egg stock expired", &inv, twoEggs,
              2, &check1, &man);
    printf("    (expired records remain visible above but contribute 0 usable)\n");

    /* ---- Scenario 6: stock changed between check and generation ---- */
    write_demo_inventory(inv_path, "Egg|5|pieces|5", "Egg|2|pieces|-1");
    if (load_inventory(inv_path, &inv) < 0) {
        return 1;
    }
    printf("\n  Stock changed after the check in scenario 1: eggs 4 -> 5\n");
    generate_shopping_list(inv_path, list_path, twoEggs, 2, &checkDemo, &list);
    print_file(list_path);

    /* ---- Scenario 7: save failure keeps the previous valid list ----- */
    printf("\n  UC-08 Generate Shopping List with an unwritable target\n");
    snprintf(bad_path, sizeof bad_path, "/nonexistent-directory-%d/shopping_list.txt",
             (int)getpid());
    generate_shopping_list(inv_path, bad_path, twoEggs, 2, NULL, &list);
    printf("    previous valid list still on disk:\n");
    print_file(list_path);

    /* ---- Scenario 8: back to the built-in two-dish case ------------- */
    write_demo_inventory(inv_path, "Egg|4|pieces|5", "Egg|2|pieces|-1");
    if (load_inventory(inv_path, &inv) < 0) {
        return 1;
    }
    printf("\n  Inventory restored to the built-in demo data\n");
    generate_shopping_list(inv_path, list_path, twoEggs, 2, &checkDemo, &list);
    print_file(list_path);

    printf("\n=============================================================\n");
    printf(" Demo finished. Rules exercised: RULE-1 name+unit aggregation,\n");
    printf(" RULE-2 manual confirmation, RULE-3 expired exclusion,\n");
    printf(" RULE-4 positive shortfalls once, RULE-5 fresh recomputation,\n");
    printf(" RULE-6 no empty list, RULE-7 save failure safety, RULE-8 3-day default.\n");
    printf("=============================================================\n");
    return 0;
}
