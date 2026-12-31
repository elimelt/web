//@ from llvm/llvm-project llvmorg-23.1.8 llvm/lib/IR/AutoUpgrade.cpp Apache-2.0-with-LLVM-exception
//@ lines 6720-6733
struct StrictFPUpgradeVisitor : public InstVisitor<StrictFPUpgradeVisitor> {
//@ drop 6721-6722 an empty constructor
  void visitCallBase(CallBase &Call) {
    if (!Call.isStrictFP())
      return;
    if (isa<ConstrainedFPIntrinsic>(&Call))
      return;
//@ drop 6728-6729 comments
    Call.removeFnAttr(Attribute::StrictFP);
    Call.addFnAttr(Attribute::NoBuiltin);
  }
};
//@ lines 6752-6758
void llvm::UpgradeFunctionAttributes(Function &F) {
//@ drop 6753-6754 comments
  if (!F.isDeclaration() && !F.hasFnAttribute(Attribute::StrictFP)) {
    StrictFPUpgradeVisitor SFPV;
    SFPV.visit(F);
  }
