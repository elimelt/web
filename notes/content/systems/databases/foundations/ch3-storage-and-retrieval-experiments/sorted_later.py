import heapq
from bisect import bisect_left
from itertools import groupby

def first(record): return record[0]

class SortedLater:
    def __init__(self, room):
        self.room = room
        self.fresh = {}   # in memory
        self.files = []   # sorted, the newest first

    def set(self, key, value):
        self.fresh[key] = value
        if len(self.fresh) == self.room:
            self.files.insert(0, sorted(self.fresh.items()))
            self.fresh = {}

    def get(self, key):
        if key in self.fresh:
            return self.fresh[key]
        for file in self.files:
            i = bisect_left(file, key, key=first)
            if i < len(file) and file[i][0] == key:
                return file[i][1]

    def merge(self, start, end):
        # Of equal keys, the newest file's comes out first.
        records = heapq.merge(*self.files[start:end], key=first)
        self.files[start:end] = [
            [next(same) for _, same in groupby(records, first)]
        ]
