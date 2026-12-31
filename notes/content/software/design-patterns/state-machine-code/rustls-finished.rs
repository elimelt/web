//@ from rustls/rustls v/0.23.49 rustls/src/client/tls13.rs Apache-2.0/ISC/MIT
//@ lines 1409-1568
struct ExpectFinished {
//@ fold 1410-1417 Configuration, transcript and keys
    config: Arc<ClientConfig>,
    server_name: ServerName<'static>,
    randoms: ConnectionRandoms,
    suite: &'static Tls13CipherSuite,
    transcript: HandshakeHash,
    key_schedule: KeyScheduleHandshake,
    kx_group: NamedGroup,
    client_auth: Option<ClientAuthDetails>,
//@ end
    cert_verified: verify::ServerCertVerified,
    sig_verified: verify::HandshakeSignatureValid,
//@ fold 1420-1420 Encrypted Client Hello
    ech_retry_configs: Option<Vec<EchConfigPayload>>,
//@ end
}

impl State<ClientConnectionData> for ExpectFinished {
    fn handle<'m>(
        self: Box<Self>,
        cx: &mut ClientContext<'_>,
        m: Message<'m>,
    ) -> hs::NextStateOrError<'m>
    where
        Self: 'm,
    {
        let mut st = *self;
        let finished =
            require_handshake_msg!(m, HandshakeType::Finished, HandshakePayload::Finished)?;

        let handshake_hash = st.transcript.current_hash();
        let expect_verify_data = st
            .key_schedule
            .sign_server_finish(&handshake_hash);

        let fin = match ConstantTimeEq::ct_eq(expect_verify_data.as_ref(), finished.bytes()).into()
        {
            true => verify::FinishedMessageVerified::assertion(),
            false => {
                return Err(cx
                    .common
                    .send_fatal_alert(AlertDescription::DecryptError, Error::DecryptError));
            }
        };

//@ cut 1451-1546 Send the client's certificate and Finished message, switch to the traffic keys
        let st = ExpectTraffic {
            config: st.config.clone(),
            session_storage: st.config.resumption.store.clone(),
            server_name: st.server_name,
            suite: st.suite,
            key_schedule,
            resumption,
            _cert_verified: st.cert_verified,
            _sig_verified: st.sig_verified,
            _fin_verified: fin,
        };

        Ok(match cx.common.is_quic() {
            true => Box::new(ExpectQuicTraffic(st)),
            false => Box::new(st),
        })
    }

//@ fold 1565-1567 A method that all states share
    fn into_owned(self: Box<Self>) -> hs::NextState<'static> {
        self
    }
//@ end
}
