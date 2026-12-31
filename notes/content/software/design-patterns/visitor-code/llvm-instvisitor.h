//@ from llvm/llvm-project llvmorg-23.1.8 llvm/include/llvm/IR/InstVisitor.h Apache-2.0-with-LLVM-exception
//@ lines 27-29
#define DELEGATE(CLASS_TO_VISIT) \
  return static_cast<SubClass*>(this)-> \
               visit##CLASS_TO_VISIT(static_cast<CLASS_TO_VISIT&>(I))
//@ lines 77-78
template<typename SubClass, typename RetTy=void>
class InstVisitor {
//@ lines 86-90
template<class Iterator>
void visit(Iterator Start, Iterator End) {
  while (Start != End)
    static_cast<SubClass*>(this)->visit(*Start++);
}
//@ lines 115-128
  RetTy visit(Instruction &I) {
//@ drop 116-118 a compile-time check of SubClass
    switch (I.getOpcode()) {
    default: llvm_unreachable("Unknown instruction type encountered!");
//@ drop 121-121 comments
#define HANDLE_INST(NUM, OPCODE, CLASS) \
    case Instruction::OPCODE: return \
           static_cast<SubClass*>(this)-> \
                      visit##OPCODE(static_cast<CLASS&>(I));
#include "llvm/IR/Instruction.def"
    }
  }
//@ lines 154-161
#define HANDLE_INST(NUM, OPCODE, CLASS) \
    RetTy visit##OPCODE(CLASS &I) { \
      if (NUM == Instruction::Call) \
        return delegateCallInst(I); \
      else \
        DELEGATE(CLASS); \
    }
#include "llvm/IR/Instruction.def"
//@ lines 215-215
RetTy visitCallInst(CallInst &I)                { DELEGATE(CallBase); }
//@ lines 274-279
RetTy visitCallBase(CallBase &I) {
//@ fold 275-276 A call that can end its block is also a terminator
  if (isa<InvokeInst>(I) || isa<CallBrInst>(I))
    return static_cast<SubClass *>(this)->visitTerminator(I);
//@ end
//@ drop 277-277 comments
  DELEGATE(Instruction);
}
//@ lines 287-287
void visitInstruction(Instruction &I) {}  // Ignore unhandled instructions
