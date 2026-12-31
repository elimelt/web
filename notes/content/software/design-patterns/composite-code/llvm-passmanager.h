//@ from llvm/llvm-project llvmorg-23.1.8 llvm/include/llvm/IR/PassManager.h Apache-2.0-with-LLVM-exception
//@ lines 184-249
template <typename IRUnitT,
          typename AnalysisManagerT = AnalysisManager<IRUnitT>,
          typename... ExtraArgTs>
class PassManager : public RequiredPassInfoMixin<
                        PassManager<IRUnitT, AnalysisManagerT, ExtraArgTs...>> {
//@ cut 189-214 Constructors and printing
  PreservedAnalyses run(IRUnitT &IR, AnalysisManagerT &AM,
                        ExtraArgTs... ExtraArgs);

  template <typename PassT>
//@ fold 219-219 Only for passes of another type than this manager
  LLVM_ATTRIBUTE_MINSIZE std::enable_if_t<!std::is_same_v<PassT, PassManager>>
//@ end
  addPass(PassT &&Pass) {
    using PassModelT =
        detail::PassModel<IRUnitT, PassT, AnalysisManagerT, ExtraArgTs...>;
//@ drop 223-224 comments
    Passes.push_back(std::unique_ptr<PassConceptT>(
        new PassModelT(std::forward<PassT>(Pass))));
  }
//@ drop 228-233 comments
  template <typename PassT>
//@ fold 235-235 Only for a pass manager of the same type
  LLVM_ATTRIBUTE_MINSIZE std::enable_if_t<std::is_same_v<PassT, PassManager>>
//@ end
  addPass(PassT &&Pass) {
    for (auto &P : Pass.Passes)
      Passes.push_back(std::move(P));
  }
//@ cut 240-247 A query, and a short name for a type
  std::vector<std::unique_ptr<PassConceptT>> Passes;
};
