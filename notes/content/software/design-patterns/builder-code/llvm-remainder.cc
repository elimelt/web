//@ from llvm/llvm-project llvmorg-23.1.8 llvm/lib/Transforms/Utils/IntegerDivision.cpp Apache-2.0-with-LLVM-exception
//@ lines 79-98
static Value *generateUnsignedRemainderCode(Value *Dividend, Value *Divisor,
                                            IRBuilder<> &Builder) {
//@ drop 81-84 comments
//@ drop 85-87 comments
  Dividend         = Builder.CreateFreeze(Dividend);
  Divisor          = Builder.CreateFreeze(Divisor);
  Value *Quotient  = Builder.CreateUDiv(Dividend, Divisor);
  Value *Product   = Builder.CreateMul(Divisor, Quotient);
  Value *Remainder = Builder.CreateSub(Dividend, Product);
//@ drop 93-93 comments
  if (Instruction *UDiv = dyn_cast<Instruction>(Quotient))
    Builder.SetInsertPoint(UDiv);
//@ drop 96-96 comments
  return Remainder;
}
