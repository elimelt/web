"""The comparison the MovieLens notebook leaves out. Uses the notebook's variables."""
import torch


def bestseller_recall(train_item, test_pairs,
                      positives_by_user, num_items, k=10):
    likes = torch.bincount(train_item, minlength=num_items)
    hits = 0
    for user, target in test_pairs:
        scores = likes.float()
        seen = positives_by_user[user] - {target}
        scores[list(seen)] = -1
        hits += target in scores.topk(k).indices.tolist()
    return hits / len(test_pairs)
