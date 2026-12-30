#!/usr/bin/env python3
"""What the text says about tiny_rpc.py: python3 test_tiny_rpc.py"""
import multiprocessing
import time

import tiny_rpc

accounts = {"ana": 100}


def pay(who, amount):
    accounts[who] -= amount
    return accounts[who]


def add_tip(prices):
    prices.append(5)
    return sum(prices)


def slow():
    time.sleep(0.3)
    return "late"


def main():
    call = tiny_rpc.remote("pay")
    try:
        call("ana", 30)
    except TimeoutError:
        print("no server: TimeoutError")
    else:
        raise AssertionError("nobody should have answered")

    server = multiprocessing.get_context("fork").Process(target=tiny_rpc.serve, args=[{"pay": pay, "add_tip": add_tip, "slow": slow}], daemon=True)
    server.start()
    time.sleep(0.3)
    try:
        assert call("ana", 30) == 70
        assert accounts["ana"] == 100, "the caller's own copy is untouched"
        prices = [10, 20]
        assert tiny_rpc.remote("add_tip")(prices) == 35
        assert prices == [10, 20], "the server changed a copy"
        try:
            tiny_rpc.remote("slow")()
        except TimeoutError:
            pass
        else:
            raise AssertionError("0.3 s should be too slow")
        time.sleep(0.2)
        assert call("ana", 30) == 40, "the late reply went to a closed socket"
    finally:
        server.terminate()
        server.join()
    print("calls, copies and timeouts behave as the text says")


if __name__ == "__main__":
    main()
