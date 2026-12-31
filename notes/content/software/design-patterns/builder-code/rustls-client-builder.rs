//@ from rustls/rustls v/0.23.49 rustls/src/client/builder.rs Apache-2.0/ISC/MIT
//@ lines 37-81
impl ConfigBuilder<ClientConfig, WantsVerifier> {
//@ cut 38-66 A shorter form that takes root certificates
    pub fn with_webpki_verifier(
        self,
        verifier: Arc<WebPkiServerVerifier>,
    ) -> ConfigBuilder<ClientConfig, WantsClientCert> {
        ConfigBuilder {
            state: WantsClientCert {
                versions: self.state.versions,
                verifier,
                client_ech_mode: self.state.client_ech_mode,
            },
            provider: self.provider,
            time_provider: self.time_provider,
            side: PhantomData,
        }
    }
//@ lines 136-191
impl ConfigBuilder<ClientConfig, WantsClientCert> {
//@ cut 137-155 A client that has a certificate
    pub fn with_no_client_auth(self) -> ClientConfig {
//@ fold 157-157 Call the next method with an object that never has a certificate
        self.with_client_cert_resolver(Arc::new(handy::FailResolveClientCert {}))
//@ end
    }
//@ drop 159-160 comments
    pub fn with_client_cert_resolver(
        self,
        client_auth_cert_resolver: Arc<dyn ResolvesClientCert>,
    ) -> ClientConfig {
//@ fold 165-166 A default that depends on the cryptographic library
        #[cfg(feature = "tls12")]
        let require_ems = self.provider.fips();
//@ end
//@ drop 167-167 comments
        ClientConfig {
//@ cut 169-189 The settings from the builder, and defaults for all others
        }
    }
