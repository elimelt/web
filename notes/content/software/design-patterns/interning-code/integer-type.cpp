//@ from llvm/llvm-project llvmorg-23.1.8 llvm/lib/IR/Type.cpp Apache-2.0-with-LLVM-exception
//@ lines 348-370
IntegerType *IntegerType::get(LLVMContext &C, unsigned NumBits) {
//@ drop 349-352 checks of the width
  switch (NumBits) {
//@ fold 354-357 Widths 1, 8, 16 and 32
  case   1: return Type::getInt1Ty(C);
  case   8: return Type::getInt8Ty(C);
  case  16: return Type::getInt16Ty(C);
  case  32: return Type::getInt32Ty(C);
//@ end
  case  64: return Type::getInt64Ty(C);
  case 128: return Type::getInt128Ty(C);
  default:
    break;
  }
//@ drop 363-363 comments
  IntegerType *&Entry = C.pImpl->IntegerTypes[NumBits];

  if (!Entry)
    Entry = new (C.pImpl->Alloc) IntegerType(C, NumBits);

  return Entry;
}
