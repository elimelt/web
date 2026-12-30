"""RFC 6298's retransmission timer, as printed in the TCP note."""


class Timer:
    srtt = None  # smoothed round trip time

    def sample(self, rtt):
        if self.srtt is None:
            self.srtt = rtt
            self.var = rtt / 2
        else:
            miss = abs(rtt - self.srtt)
            self.var += (miss - self.var) / 4
            self.srtt += (rtt - self.srtt) / 8

    def rto(self):
        return self.srtt + 4 * self.var
