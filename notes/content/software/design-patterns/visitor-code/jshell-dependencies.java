//@ from openjdk/jdk jdk-26-ga src/jdk.jshell/share/classes/jdk/jshell/TreeDependencyScanner.java GPL-2.0-with-classpath-exception
//@ lines 45-128
class TreeDependencyScanner extends TreeScanner<Void, Set<String>> {

    private final Set<String> decl = new HashSet<>();
    private final Set<String> body = new HashSet<>();

//@ fold 50-64 Start the walk, return the results, add a name to a set
    public void scan(Tree node) {
        scan(node, decl);
    }

    public Collection<String> declareReferences() {
        return decl;
    }

    public Collection<String> bodyReferences() {
        return body;
    }

    private void add(Set<String> p, Name name) {
        p.add(name.toString());
    }
//@ end
//@ drop 65-67 comments
//@ fold 68-78 Classes: names in the members go to body, all others to p
    @Override
    @SuppressWarnings("preview")
    public Void visitClass(ClassTree node, Set<String> p) {
        scan(node.getModifiers(), p);
        scan(node.getTypeParameters(), p);
        scan(node.getExtendsClause(), p);
        scan(node.getImplementsClause(), p);
        scan(node.getPermitsClause(), p);
        scan(node.getMembers(), body);
        return null;
    }
//@ end

    @Override
    public Void visitMethod(MethodTree node, Set<String> p) {
        scan(node.getModifiers(), p);
        scan(node.getReturnType(), p);
        scan(node.getTypeParameters(), p);
        scan(node.getParameters(), p);
        scan(node.getReceiverParameter(), p);
        scan(node.getThrows(), p);
        scan(node.getBody(), body);
        scan(node.getDefaultValue(), body);
        return null;
    }

//@ fold 93-100 Variables: names in the initial value go to body, all others to p
    @Override
    public Void visitVariable(VariableTree node, Set<String> p) {
        scan(node.getModifiers(), p);
        scan(node.getType(), p);
        scan(node.getNameExpression(), p);
        scan(node.getInitializer(), body);
        return null;
    }
//@ end
//@ drop 101-103 comments
//@ fold 104-112 Skip package and import declarations
    @Override
    public Void visitPackage(PackageTree node, Set<String> p) {
        return null;
    }

    @Override
    public Void visitImport(ImportTree node, Set<String> p) {
        return null;
    }
//@ end
//@ drop 113-116 comments
//@ fold 117-121 For a.b, add b and continue with a
    @Override
    public Void visitMemberSelect(MemberSelectTree node, Set<String> p) {
        add(p, node.getIdentifier());
        return super.visitMemberSelect(node, p);
    }
//@ end

    @Override
    public Void visitIdentifier(IdentifierTree node, Set<String> p) {
        add(p, node.getName());
        return super.visitIdentifier(node, p);
    }
}
