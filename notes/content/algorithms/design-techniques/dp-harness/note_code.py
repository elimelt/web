"""The functions printed in the dynamic programming note, by the names that
check_samples.py and experiments.py use for them. The note prints these same
files, so what is tested is what is read.
"""
import alignment
import alignment_two_rows
import bellman_ford
import connected_sets
import increasing
import knapsack
import knapsack_greedy
import knapsack_rounded
import longest_path
import max_rectangle
import post_offices
import rna_pairs
import run_limits
import run_limits_letters
import schedule_cached
import schedule_table


def load():
    return {
        "best_schedule": lambda jobs: schedule_cached.best(tuple(jobs)),
        "max_weight_schedule": lambda jobs: schedule_table.schedule(jobs)[0],
        "chosen_jobs": lambda jobs: schedule_table.schedule(jobs)[1],
        "knapsack_rec": knapsack.knapsack_rec,
        "knapsack_it": knapsack.knapsack_it,
        "knapsack_one_row": knapsack.knapsack_one_row,
        "knapsack_rounded": knapsack_rounded.knapsack_rounded,
        "half_the_best": knapsack_greedy.half_the_best,
        "num_strings": run_limits.num_strings,
        "num_strings_letters": run_limits_letters.num_strings,
        "min_dist_td": post_offices.min_dist_td,
        "ssi": rna_pairs.ssi,
        "align_cost": alignment.align_cost,
        "alignment": alignment.alignment,
        "align_cost_two_rows": lambda *a: alignment_two_rows.last_row(*a)[-1],
        "hirschberg": alignment_two_rows.hirschberg,
        "longest_path": longest_path.longest_path,
        "LIS": increasing.LIS,
        "lis_length": increasing.lis_length,
        "bellman_ford": bellman_ford.bellman_ford,
        "count_connected": connected_sets.count_connected,
        "max_rectangle": max_rectangle.max_rectangle,
    }
