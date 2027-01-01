//@ from openjdk/jdk jdk-26-ga src/java.base/share/classes/java/util/concurrent/CopyOnWriteArrayList.java GPL-2.0-with-classpath-exception
//@ lines 109-112
final transient Object lock = new Object();
//@ drop 110-111 comments
private transient volatile Object[] array;
//@ lines 468-477
public boolean add(E e) {
    synchronized (lock) {
        Object[] es = getArray();
        int len = es.length;
        es = Arrays.copyOf(es, len + 1);
        es[len] = e;
        setArray(es);
        return true;
    }
}
//@ lines 1121-1123
public Iterator<E> iterator() {
    return new COWIterator<E>(getArray(), 0);
}
//@ lines 1175-1199
static final class COWIterator<E> implements ListIterator<E> {
//@ drop 1176-1176 comments
    private final Object[] snapshot;
//@ drop 1178-1178 comments
    private int cursor;
//@ drop 1180-1180 comments
    COWIterator(Object[] es, int initialCursor) {
        cursor = initialCursor;
        snapshot = es;
    }
//@ drop 1185-1185 comments
    public boolean hasNext() {
        return cursor < snapshot.length;
    }
//@ drop 1189-1194 the operations for moving backwards
    public E next() {
        if (! hasNext())
            throw new NoSuchElementException();
        return (E) snapshot[cursor++];
    }
