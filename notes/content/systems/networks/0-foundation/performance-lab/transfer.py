from math import ceil

DATA, PACKET = 1448, 1500  # bytes in a full packet

def transfer_time(size, rate, rtt, window=10, new=True):
    """Seconds until the last byte of an answer arrives."""
    packets = ceil(size / DATA)
    one = PACKET * 8 / rate
    t = 2 * rtt if new else rtt
    while packets > window:
        # The next window starts when the first
        # acknowledgement is back, or when this
        # window has been sent, if that is later.
        t += max(one + rtt, window * one)
        packets -= window
        window *= 2
    return t + packets * one
