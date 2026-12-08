"""Warp-level memory-access rules, written from the CUDA documentation.

Global memory (CUDA C++ Best Practices Guide, "Coalesced Access to Global
Memory"; CUDA Programming Guide 2.3.4.1): a warp's concurrent accesses are
serviced by as many 32-byte transactions (sectors) as are needed to cover
the addresses its active threads touch.

Shared memory (CUDA Programming Guide 2.3.4.2, compute capability 5.x and
later): 32 banks, successive 32-bit words in successive banks, one 32-bit
word per bank per clock. Threads that read the same word get it by
broadcast; a request with several distinct words in one bank is split into
as many conflict-free requests ("wavefronts" in Nsight Compute) as the
largest number of distinct words any bank must deliver.

All functions take integer arrays of shape (n, lanes) and a boolean mask of
the same shape (True = the lane is active), and return one count per row.
"""
import numpy as np

SECTOR = 32  # bytes
WORD = 4     # bytes


def sectors(byte_addr, active, size=WORD):
    """Distinct 32-byte sectors touched by each warp request."""
    first = byte_addr // SECTOR
    last = (byte_addr + size - 1) // SECTOR
    big = np.iinfo(np.int64).max
    parts = [np.where(active, first, big)]
    if np.any(last != first):
        parts.append(np.where(active, last, big))
    s = np.sort(np.concatenate(parts, axis=1), axis=1)
    new = np.ones_like(s, dtype=bool)
    new[:, 1:] = s[:, 1:] != s[:, :-1]
    new &= s != big
    return new.sum(axis=1)


def ideal_sectors(active, size=WORD):
    """Sectors a request needs if its bytes were contiguous and aligned."""
    return -(-(active.sum(axis=1) * size) // SECTOR)


def wavefronts(word_idx, active, banks=32):
    """Conflict-free shared-memory requests needed for each warp request."""
    n, lanes = word_idx.shape
    big = np.iinfo(np.int64).max
    w = np.sort(np.where(active, word_idx, big), axis=1)
    first = np.ones_like(w, dtype=bool)
    first[:, 1:] = w[:, 1:] != w[:, :-1]
    first &= w != big
    rows = np.repeat(np.arange(n), lanes).reshape(n, lanes)
    bank = np.where(first, w % banks, 0)
    counts = np.bincount((rows * banks + bank)[first], minlength=n * banks)
    return counts.reshape(n, banks).max(axis=1)
