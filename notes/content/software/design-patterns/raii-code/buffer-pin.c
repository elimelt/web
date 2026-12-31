//@ from postgres/postgres REL_18_7 src/backend/storage/buffer/bufmgr.c PostgreSQL
//@ lines 244-251
const ResourceOwnerDesc buffer_pin_resowner_desc =
{
	.name = "buffer pin",
	.release_phase = RESOURCE_RELEASE_BEFORE_LOCKS,
	.release_priority = RELEASE_PRIO_BUFFER_PINS,
	.ReleaseResource = ResOwnerReleaseBufferPin,
	.DebugPrint = ResOwnerPrintBufferPin
};
