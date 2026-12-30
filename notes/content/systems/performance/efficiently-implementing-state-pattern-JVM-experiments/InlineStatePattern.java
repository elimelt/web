/** Rebuilt from a description. The class that was timed in 2024 is lost. */
public class InlineStatePattern {
  enum DocumentState {
    DRAFT {
      String handle(String t) { return "Draft: " + t; }
      DocumentState nextState() { return MODERATION; }
    },
    MODERATION {
      String handle(String t) { return "Moderation: " + t; }
      DocumentState nextState() { return PUBLISHED; }
    },
    PUBLISHED {
      String handle(String t) { return "Published: " + t; }
      DocumentState nextState() { return this; }
    };
    abstract String handle(String title);
    abstract DocumentState nextState();
  }

  static class Document {
    DocumentState state = DocumentState.DRAFT;
    final String title;
    Document(String title) { this.title = title; }

    String handleState() {
      DocumentState n = state.nextState();
      if (n != state) state = n;
      return n.handle(title);
    }
  }
}
