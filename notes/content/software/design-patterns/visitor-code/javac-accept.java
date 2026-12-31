//@ from openjdk/jdk jdk-26-ga src/jdk.compiler/share/classes/com/sun/tools/javac/tree/JCTree.java GPL-2.0-with-classpath-exception
//@ lines 1583-1614
public static class JCConditional extends JCPolyExpression implements ConditionalExpressionTree {
    public JCExpression cond;
    public JCExpression truepart;
    public JCExpression falsepart;
//@ fold 1587-1594 Constructor
    protected JCConditional(JCExpression cond,
                          JCExpression truepart,
                          JCExpression falsepart)
    {
        this.cond = cond;
        this.truepart = truepart;
        this.falsepart = falsepart;
    }
//@ end
//@ cut 1595-1605 The compiler's internal visitor class, and access to the fields
    @Override @DefinedBy(Api.COMPILER_TREE)
    public <R,D> R accept(TreeVisitor<R,D> v, D d) {
        return v.visitConditionalExpression(this, d);
    }
//@ cut 1610-1613 A tag for this type of node
}
