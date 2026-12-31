//@ from torvalds/linux v7.4 include/linux/cleanup.h GPL-2.0
//@ lines 210-215
#define DEFINE_FREE(_name, _type, _free)				\
	static __always_inline void __free_##_name(void *p)		\
		__context_unsafe(/* _free may release a lock */)	\
	{ _type _T = *(_type *)p; _free; }

#define __free(_name)	__cleanup(__free_##_name)
//@ lines 229-232
#define no_free_ptr(p) \
	((typeof(p)) __must_check_fn((__force const volatile void *)__get_and_null(p, NULL)))

#define return_ptr(p)	return no_free_ptr(p)
//@ lines 299-301
#define CLASS(_name, var)						\
	class_##_name##_t var __cleanup(class_##_name##_destructor) =	\
		class_##_name##_constructor
//@ lines 417-418
#define guard(_name) \
	CLASS(_name, __UNIQUE_ID(guard))
