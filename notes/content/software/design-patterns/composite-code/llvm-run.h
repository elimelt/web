//@ from llvm/llvm-project llvmorg-23.1.8 llvm/include/llvm/IR/PassManagerImpl.h Apache-2.0-with-LLVM-exception
//@ lines 27-98
template <typename IRUnitT, typename AnalysisManagerT, typename... ExtraArgTs>
PreservedAnalyses PassManager<IRUnitT, AnalysisManagerT, ExtraArgTs...>::run(
    IRUnitT &IR, AnalysisManagerT &AM, ExtraArgTs... ExtraArgs) {
//@ fold 30-54 Name the running pass in a crash report
  class StackTraceEntry : public PrettyStackTraceEntry {
    const PassInstrumentation &PI;
    IRUnitT &IR;
    PassConceptT *Pass = nullptr;

  public:
    explicit StackTraceEntry(const PassInstrumentation &PI, IRUnitT &IR)
        : PI(PI), IR(IR) {}

    void setPass(PassConceptT *P) { Pass = P; }

    void print(raw_ostream &OS) const override {
      OS << "Running pass \"";
      if (Pass)
        Pass->printPipeline(OS, [this](StringRef ClassName) {
          auto PassName = PI.getPassNameForClassName(ClassName);
          return PassName.empty() ? ClassName : PassName;
        });
      else
        OS << "unknown";
      OS << "\" on ";
      printIRUnitNameForStackTrace(OS, IR);
      OS << "\n";
    }
  };
//@ end
//@ drop 55-55 comments
  PreservedAnalyses PA = PreservedAnalyses::all();
//@ drop 57-57 comments
//@ fold 58-66 Get the hooks to be called around each pass
  // Request PassInstrumentation from analysis manager, will use it to run
  // instrumenting callbacks for the passes later.
  // Here we use std::tuple wrapper over getResult which helps to extract
  // AnalysisManager's arguments out of the whole ExtraArgs set.
  PassInstrumentation PI =
      detail::getAnalysisResult<PassInstrumentationAnalysis>(
          AM, IR, std::tuple<ExtraArgTs...>(ExtraArgs...));

  StackTraceEntry Entry(PI, IR);
//@ end
  for (auto &Pass : Passes) {
//@ fold 68-74 Call the hook before the pass, which can skip it
    Entry.setPass(&*Pass);

    // Check the PassInstrumentation's BeforePass callbacks before running the
    // pass, skip its execution completely if asked to (callback returns
    // false).
    if (!PI.runBeforePass<IRUnitT>(*Pass, IR))
      continue;
//@ end
//@ drop 75-75 comments
    PreservedAnalyses PassPA = Pass->run(IR, AM, ExtraArgs...);
//@ drop 77-79 comments
    AM.invalidate(IR, PassPA);
//@ drop 81-81 comments
//@ fold 82-84 Call the hook after the pass
    // Call onto PassInstrumentation's AfterPass callbacks immediately after
    // running the pass.
    PI.runAfterPass<IRUnitT>(*Pass, IR, PassPA);
//@ end
//@ drop 85-87 comments
    PA.intersect(std::move(PassPA));
  }
//@ drop 90-94 comments
  PA.preserveSet<AllAnalysesOn<IRUnitT>>();
//@ drop 96-96 comments
  return PA;
}
