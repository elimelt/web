//@ from llvm/llvm-project llvmorg-23.1.8 llvm/lib/IR/LLVMContextImpl.h Apache-2.0-with-LLVM-exception
//@ lines 137-145
bool operator==(const KeyTy &that) const {
  if (ReturnType != that.ReturnType)
    return false;
  if (isVarArg != that.isVarArg)
    return false;
  if (Params != that.Params)
    return false;
  return true;
}
