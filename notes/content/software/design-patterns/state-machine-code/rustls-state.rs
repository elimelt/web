//@ from rustls/rustls v/0.23.49 rustls/src/common_state.rs Apache-2.0/ISC/MIT
//@ lines 933-966
pub(crate) trait State<Data>: Send + Sync {
    fn handle<'m>(
        self: Box<Self>,
        cx: &mut Context<'_, Data>,
        message: Message<'m>,
    ) -> Result<Box<dyn State<Data> + 'm>, Error>
    where
        Self: 'm;

//@ cut 942-965 Methods that only some states implement
}
//@ lines 227-231
match state.handle(&mut cx, msg) {
    Ok(next) => {
        state = next.into_owned();
        Ok(state)
    }
