def serve(queue, seats, one_pass):
    batch = []
    while queue or batch:
        if not batch:
            while queue and len(batch) < seats:
                batch.append(queue.popleft())
        one_pass(batch)
        if all(r.done for r in batch):
            batch = [r for r in batch if not r.done]
