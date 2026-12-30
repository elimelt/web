import java.util.List;

class NoCount {
    void run(List<String> users) {
        int count = 0;
        users.forEach(u -> count++);
    }
}
