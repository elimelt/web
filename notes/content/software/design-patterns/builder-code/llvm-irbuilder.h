//@ from llvm/llvm-project llvmorg-23.1.8 llvm/include/llvm/IR/IRBuilder.h Apache-2.0-with-LLVM-exception
//@ lines 114-150
class IRBuilderBase {
//@ cut 115-119 Position in the source code, for debuggers
  BasicBlock *BB;
  BasicBlock::iterator InsertPt;
//@ cut 122-122 The context, which owns types and constants
  const IRBuilderFolder &Folder;
//@ cut 124-144 The inserter, settings for floating-point operations, and the constructor
  template<typename InstTy>
  InstTy *Insert(InstTy *I, const Twine &Name = "") const {
    Inserter.InsertHelper(I, Name, InsertPt);
    SetInstDebugLocation(I);
    return I;
  }
//@ lines 181-184
void SetInsertPoint(BasicBlock *TheBB) {
  BB = TheBB;
  InsertPt = BB->end();
}
//@ lines 1366-1374
BinaryOperator *CreateInsertNUWNSWBinOp(BinaryOperator::BinaryOps Opc,
                                        Value *LHS, Value *RHS,
                                        const Twine &Name,
                                        bool HasNUW, bool HasNSW) {
  BinaryOperator *BO = Insert(BinaryOperator::Create(Opc, LHS, RHS), Name);
//@ fold 1371-1372 Set the flags on the new instruction
  if (HasNUW) BO->setHasNoUnsignedWrap();
  if (HasNSW) BO->setHasNoSignedWrap();
//@ end
  return BO;
}
//@ lines 1422-1429
Value *CreateAdd(Value *LHS, Value *RHS, const Twine &Name = "",
                 bool HasNUW = false, bool HasNSW = false) {
  if (Value *V =
          Folder.FoldNoWrapBinOp(Instruction::Add, LHS, RHS, HasNUW, HasNSW))
    return V;
  return CreateInsertNUWNSWBinOp(Instruction::Add, LHS, RHS, Name, HasNUW,
                                 HasNSW);
}
