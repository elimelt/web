"""python3 test_rules.py : each rule on a small log made for it."""
import unittest
from datetime import datetime, timedelta

import exercise
import rules

T = datetime(2027, 1, 5, 2, 40)


def line(second, event, who="odalys", **more):
    return {"at": T + timedelta(seconds=second), "event": event, "who": who, **more}


class Rules(unittest.TestCase):
    def rings(self, rule, log):
        return [(x["at"] - T).total_seconds() for x in rule(log)]

    def test_guessing(self):
        wrong = [line(i, "wrong password") for i in range(12)]
        self.assertEqual(self.rings(rules.guessing, wrong), [9])
        self.assertEqual(self.rings(rules.guessing, wrong[:9]), [])

    def test_held_tries_count_only_after_the_change(self):
        log = [line(i, "wrong password" if i < 5 else "held") for i in range(10)]
        self.assertEqual(self.rings(rules.guessing, log), [])
        self.assertEqual(self.rings(rules.guessing_held, log), [9])

    def test_copying(self):
        small = [line(i, "read", file=f"{i}", bytes=3_000_000) for i in range(12)]
        self.assertEqual(self.rings(rules.big_file, small), [])
        self.assertEqual(self.rings(rules.much_copied, small), [6])
        big = [line(0, "read", file="x", bytes=20_000_000)]
        self.assertEqual(self.rings(rules.big_file, big), [0])
        self.assertEqual(self.rings(rules.much_copied, big), [0])

    def test_decoy(self):
        log = [line(0, "read", file="weather.txt", bytes=1), line(1, "read", file="old-passwords.txt", bytes=1)]
        self.assertEqual(self.rings(rules.decoy, log), [1])

    def test_new_hour(self):
        day = 86400
        log = [line(-2 * day, "login"), line(-day, "login"), line(-day + 3600 * 6, "login"), line(0, "login"), line(1, "login", who="wim")]
        # The first login of all teaches the hour; only the one at 08:40 is new.
        self.assertEqual(self.rings(rules.new_hour, log), [-day + 3600 * 6])

    def test_the_stolen_password_at_a_usual_hour_rings_nothing(self):
        past = [{**x, "at": datetime.fromisoformat(x["at"])} for x in exercise.history()]
        for hour, rings in ((2, [0]), (9, [])):
            at = T.replace(hour=hour)
            got = [x["at"] for x in rules.new_hour([*past, {"at": at, "event": "login", "who": "odalys"}]) if x["at"] >= T]
            self.assertEqual(len(got), len(rings))

    def test_settings_and_calls(self):
        log = [line(0, "settings changed"), line(1, "call refused"), line(2, "read", file="a", bytes=1)]
        self.assertEqual(self.rings(rules.settings, log), [0])
        self.assertEqual(self.rings(rules.call_refused, log), [1])


if __name__ == "__main__":
    unittest.main()
