//@ from llvm/llvm-project llvmorg-23.1.8 llvm/lib/IR/Type.cpp Apache-2.0-with-LLVM-exception
//@ lines 432-456
FunctionType *FunctionType::get(Type *ReturnType,
                                ArrayRef<Type*> Params, bool isVarArg) {
  LLVMContextImpl *pImpl = ReturnType->getContext().pImpl;
  const FunctionTypeKeyInfo::KeyTy Key(ReturnType, Params, isVarArg);
  FunctionType *FT;
//@ drop 437-441 comments
  auto Insertion = pImpl->FunctionTypes.insert_as(nullptr, Key);
  if (Insertion.second) {
//@ drop 444-445 comments
    FT = (FunctionType *)pImpl->Alloc.Allocate(
        sizeof(FunctionType) + sizeof(Type *) * (Params.size() + 1),
        alignof(FunctionType));
    new (FT) FunctionType(ReturnType, Params, isVarArg);
    *Insertion.first = FT;
  } else {
//@ drop 452-452 comments
    FT = *Insertion.first;
  }
  return FT;
}
