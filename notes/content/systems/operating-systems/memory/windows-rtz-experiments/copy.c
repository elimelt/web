struct msg { long a, b, c, d; };

void take(struct msg *to, const struct msg *from)
{
    *to = *from;
}
