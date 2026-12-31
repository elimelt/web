//@ from openjdk/jdk jdk-26-ga src/jdk.compiler/share/classes/com/sun/source/util/TreeScanner.java GPL-2.0-with-classpath-exception
//@ lines 90-92
public R scan(Tree tree, P p) {
    return (tree == null) ? null : tree.accept(this, p);
}
//@ lines 468-474
@Override
public R visitConditionalExpression(ConditionalExpressionTree node, P p) {
    R r = scan(node.getCondition(), p);
    r = scanAndReduce(node.getTrueExpression(), p, r);
    r = scanAndReduce(node.getFalseExpression(), p, r);
    return r;
}
