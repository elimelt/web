def follow(get, copy):
    """Keep `copy` equal to the server's ConfigMaps."""
    at = None
    while True:
        if at is None:
            page = get("/configmaps")
            copy.clear()
            for obj in page["items"]:
                copy[obj["metadata"]["name"]] = obj
            at = page["metadata"]["resourceVersion"]
        query = f"watch=1&resourceVersion={at}"
        query += "&allowWatchBookmarks=true"
        for event in get(f"/configmaps?{query}"):
            obj = event["object"]
            if event["type"] == "ERROR":
                if obj["code"] != 410:
                    raise RuntimeError(obj["message"])
                at = None
                break
            at = obj["metadata"]["resourceVersion"]
            if event["type"] == "DELETED":
                del copy[obj["metadata"]["name"]]
            elif event["type"] != "BOOKMARK":
                copy[obj["metadata"]["name"]] = obj
