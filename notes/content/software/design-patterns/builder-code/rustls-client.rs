//@ from rustls/rustls v/0.23.49 examples/src/bin/simpleclient.rs Apache-2.0/ISC/MIT
//@ lines 22-29
let mut config = rustls::ClientConfig::builder_with_provider(Arc::new(default_provider()))
    .with_safe_default_protocol_versions()
    .unwrap()
    .with_root_certificates(root_store)
    .with_no_client_auth();
//@ drop 27-28 comments
config.key_log = Arc::new(rustls::KeyLogFile::new());
