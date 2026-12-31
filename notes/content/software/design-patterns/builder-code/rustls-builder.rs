//@ from rustls/rustls v/0.23.49 rustls/src/builder.rs Apache-2.0/ISC/MIT
//@ lines 163-169
#[derive(Clone)]
pub struct ConfigBuilder<Side: ConfigSide, State> {
    pub(crate) state: State,
    pub(crate) provider: Arc<CryptoProvider>,
    pub(crate) time_provider: Arc<dyn TimeProvider>,
    pub(crate) side: PhantomData<Side>,
}
