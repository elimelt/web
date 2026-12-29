# gcc -O3 -march=x86-64-v3 (then -v4) -S loops.c, gcc (Ubuntu 13.3.0-6ubuntu2~24.04.2) 13.3.0
# ---- x86-64-v3
	.file	"loops.c"
	.text
	.p2align 4
	.globl	choose
	.type	choose, @function
choose:
	endbr64
	testq	%r8, %r8
	je	.L43
	pushq	%rbp
	leaq	-1(%r8), %rax
	movq	%rdx, %r9
	movl	%ecx, %r11d
	movq	%rsp, %rbp
	pushq	%r12
	pushq	%rbx
	cmpq	$2, %rax
	jbe	.L23
	leaq	4(%rsi), %rcx
	movq	%rdi, %rdx
	subq	%rcx, %rdx
	cmpq	$24, %rdx
	jbe	.L23
	leaq	4(%r9), %rcx
	movq	%rdi, %rdx
	subq	%rcx, %rdx
	cmpq	$24, %rdx
	jbe	.L23
	cmpq	$6, %rax
	jbe	.L24
	movq	%r8, %rdx
	vmovd	%r11d, %xmm3
	xorl	%eax, %eax
	shrq	$3, %rdx
	vpbroadcastd	%xmm3, %ymm3
	salq	$5, %rdx
.L5:
	vmovdqu	(%rsi,%rax), %ymm1
	vpaddd	(%r9,%rax), %ymm1, %ymm2
	vpsubd	(%r9,%rax), %ymm1, %ymm0
	vpcmpgtd	%ymm1, %ymm3, %ymm1
	vpblendvb	%ymm1, %ymm2, %ymm0, %ymm0
	vmovdqu	%ymm0, (%rdi,%rax)
	addq	$32, %rax
	cmpq	%rdx, %rax
	jne	.L5
	movq	%r8, %rax
	andq	$-8, %rax
	testb	$7, %r8b
	je	.L39
	movq	%r8, %rdx
	subq	%rax, %rdx
	leaq	-1(%rdx), %rcx
	cmpq	$2, %rcx
	jbe	.L47
	vzeroupper
.L4:
	vmovdqu	(%rsi,%rax,4), %xmm2
	vmovd	%r11d, %xmm4
	vpaddd	(%r9,%rax,4), %xmm2, %xmm3
	movq	%rdx, %rcx
	vpshufd	$0, %xmm4, %xmm1
	vpsubd	(%r9,%rax,4), %xmm2, %xmm0
	andq	$-4, %rcx
	vpcmpgtd	%xmm2, %xmm1, %xmm1
	vpblendvb	%xmm1, %xmm3, %xmm0, %xmm0
	vmovdqu	%xmm0, (%rdi,%rax,4)
	addq	%rcx, %rax
	andl	$3, %edx
	je	.L41
.L9:
	movl	(%rsi,%rax,4), %r10d
	movl	(%r9,%rax,4), %ebx
	leaq	0(,%rax,4), %rdx
	movl	%r10d, %ecx
	leal	(%r10,%rbx), %r12d
	subl	%ebx, %ecx
	cmpl	%r11d, %r10d
	cmovl	%r12d, %ecx
	movl	%ecx, (%rdi,%rdx)
	leaq	1(%rax), %rcx
	cmpq	%r8, %rcx
	jnb	.L41
	movl	4(%rsi,%rdx), %r10d
	movl	4(%r9,%rdx), %ebx
	movl	%r10d, %ecx
	leal	(%r10,%rbx), %r12d
	subl	%ebx, %ecx
	cmpl	%r10d, %r11d
	cmovg	%r12d, %ecx
	addq	$2, %rax
	movl	%ecx, 4(%rdi,%rdx)
	cmpq	%r8, %rax
	jnb	.L41
	movl	8(%rsi,%rdx), %ecx
	movl	8(%r9,%rdx), %eax
	movl	%ecx, %esi
	subl	%eax, %esi
	addl	%ecx, %eax
	cmpl	%ecx, %r11d
	cmovle	%esi, %eax
	movl	%eax, 8(%rdi,%rdx)
.L41:
	popq	%rbx
	popq	%r12
	popq	%rbp
	ret
	.p2align 4,,10
	.p2align 3
.L23:
	xorl	%eax, %eax
	.p2align 4,,10
	.p2align 3
.L20:
	movl	(%rsi,%rax,4), %ecx
	movl	(%r9,%rax,4), %r10d
	movl	%ecx, %edx
	leal	(%r10,%rcx), %ebx
	subl	%r10d, %edx
	cmpl	%r11d, %ecx
	cmovl	%ebx, %edx
	movl	%edx, (%rdi,%rax,4)
	addq	$1, %rax
	cmpq	%rax, %r8
	jne	.L20
	popq	%rbx
	popq	%r12
	popq	%rbp
	ret
	.p2align 4,,10
	.p2align 3
.L43:
	ret
.L24:
	movq	%r8, %rdx
	xorl	%eax, %eax
	jmp	.L4
.L39:
	vzeroupper
	jmp	.L41
.L47:
	vzeroupper
	jmp	.L9
	.size	choose, .-choose
	.p2align 4
	.globl	add_where
	.type	add_where, @function
add_where:
	endbr64
	movq	%rdx, %r10
	testq	%r8, %r8
	je	.L73
	leaq	-1(%r8), %rax
	cmpq	$6, %rax
	jbe	.L61
	movq	%r8, %r9
	vmovd	%ecx, %xmm2
	xorl	%eax, %eax
	xorl	%edx, %edx
	shrq	$3, %r9
	vpbroadcastd	%xmm2, %ymm2
	jmp	.L52
	.p2align 4,,10
	.p2align 3
.L51:
	addq	$1, %rdx
	addq	$32, %rax
	cmpq	%rdx, %r9
	je	.L74
.L52:
	vmovdqu	(%rsi,%rax), %ymm1
	vpcmpgtd	%ymm1, %ymm2, %ymm0
	vptest	%ymm0, %ymm0
	je	.L51
	vpmaskmovd	(%r10,%rax), %ymm0, %ymm3
	addq	$1, %rdx
	vpaddd	%ymm3, %ymm1, %ymm1
	vpmaskmovd	%ymm1, %ymm0, (%rdi,%rax)
	addq	$32, %rax
	cmpq	%rdx, %r9
	jne	.L52
	.p2align 4,,10
	.p2align 3
.L74:
	movq	%r8, %rax
	andq	$-8, %rax
	testb	$7, %r8b
	je	.L75
	vzeroupper
.L50:
	movq	%r8, %rdx
	subq	%rax, %rdx
	leaq	-1(%rdx), %r9
	cmpq	$2, %r9
	jbe	.L54
	vmovdqu	(%rsi,%rax,4), %xmm1
	vmovd	%ecx, %xmm4
	vpshufd	$0, %xmm4, %xmm0
	vpcmpgtd	%xmm1, %xmm0, %xmm0
	vptest	%xmm0, %xmm0
	jne	.L76
.L55:
	movq	%rdx, %r9
	andq	$-4, %r9
	addq	%r9, %rax
	andl	$3, %edx
	je	.L73
.L54:
	movl	(%rsi,%rax,4), %r9d
	leaq	0(,%rax,4), %rdx
	cmpl	%ecx, %r9d
	jl	.L77
.L57:
	leaq	1(%rax), %r9
	cmpq	%r8, %r9
	jnb	.L73
	movl	4(%rsi,%rdx), %r9d
	cmpl	%r9d, %ecx
	jle	.L58
	addl	4(%r10,%rdx), %r9d
	movl	%r9d, 4(%rdi,%rdx)
.L58:
	addq	$2, %rax
	cmpq	%r8, %rax
	jnb	.L73
	movl	8(%rsi,%rdx), %eax
	cmpl	%eax, %ecx
	jle	.L73
	addl	8(%r10,%rdx), %eax
	movl	%eax, 8(%rdi,%rdx)
.L73:
	ret
	.p2align 4,,10
	.p2align 3
.L77:
	addl	(%r10,%rax,4), %r9d
	movl	%r9d, (%rdi,%rax,4)
	jmp	.L57
	.p2align 4,,10
	.p2align 3
.L76:
	vpmaskmovd	(%r10,%rax,4), %xmm0, %xmm2
	vpaddd	%xmm2, %xmm1, %xmm1
	vpmaskmovd	%xmm1, %xmm0, (%rdi,%rax,4)
	jmp	.L55
	.p2align 4,,10
	.p2align 3
.L75:
	vzeroupper
	ret
.L61:
	xorl	%eax, %eax
	jmp	.L50
	.size	add_where, .-add_where
	.ident	"GCC: (Ubuntu 13.3.0-6ubuntu2~24.04.2) 13.3.0"
	.section	.note.GNU-stack,"",@progbits
	.section	.note.gnu.property,"a"
	.align 8
	.long	1f - 0f
	.long	4f - 1f
	.long	5
0:
	.string	"GNU"
1:
	.align 8
	.long	0xc0000002
	.long	3f - 2f
2:
	.long	0x3
3:
	.align 8
4:
# ---- x86-64-v4
	.file	"loops.c"
	.text
	.p2align 4
	.globl	choose
	.type	choose, @function
choose:
	endbr64
	testq	%r8, %r8
	je	.L57
	pushq	%rbp
	leaq	-1(%r8), %rax
	movq	%rdi, %r9
	movl	%ecx, %r10d
	movq	%rsp, %rbp
	pushq	%r12
	pushq	%rbx
	cmpq	$6, %rax
	jbe	.L31
	leaq	4(%rsi), %rdi
	movq	%r9, %rcx
	subq	%rdi, %rcx
	cmpq	$56, %rcx
	jbe	.L31
	leaq	4(%rdx), %rdi
	movq	%r9, %rcx
	subq	%rdi, %rcx
	cmpq	$56, %rcx
	jbe	.L31
	cmpq	$14, %rax
	jbe	.L32
	movq	%r8, %rcx
	vpbroadcastd	%r10d, %zmm1
	xorl	%eax, %eax
	shrq	$4, %rcx
	salq	$6, %rcx
.L5:
	vmovdqu32	(%rsi,%rax), %zmm2
	vpsubd	(%rdx,%rax), %zmm2, %zmm0
	vpcmpd	$1, %zmm1, %zmm2, %k1
	vpaddd	(%rdx,%rax), %zmm2, %zmm0{%k1}
	vmovdqu32	%zmm0, (%r9,%rax)
	addq	$64, %rax
	cmpq	%rcx, %rax
	jne	.L5
	movq	%r8, %rax
	andq	$-16, %rax
	testb	$15, %r8b
	je	.L54
	movq	%r8, %rcx
	subq	%rax, %rcx
	leaq	-1(%rcx), %rdi
	cmpq	$6, %rdi
	jbe	.L9
.L4:
	vmovdqu	(%rsi,%rax,4), %ymm1
	vpbroadcastd	%r10d, %ymm0
	movq	%rcx, %rdi
	andq	$-8, %rdi
	vpcmpd	$1, %ymm0, %ymm1, %k1
	vpsubd	(%rdx,%rax,4), %ymm1, %ymm0
	vpaddd	(%rdx,%rax,4), %ymm1, %ymm0{%k1}
	vmovdqu	%ymm0, (%r9,%rax,4)
	addq	%rdi, %rax
	andl	$7, %ecx
	je	.L54
.L9:
	movl	(%rsi,%rax,4), %r11d
	movl	(%rdx,%rax,4), %ebx
	leaq	0(,%rax,4), %rcx
	movl	%r11d, %edi
	leal	(%r11,%rbx), %r12d
	subl	%ebx, %edi
	cmpl	%r10d, %r11d
	cmovl	%r12d, %edi
	movl	%edi, (%r9,%rcx)
	leaq	1(%rax), %rdi
	cmpq	%r8, %rdi
	jnb	.L54
	movl	4(%rsi,%rcx), %r11d
	movl	4(%rdx,%rcx), %ebx
	movl	%r11d, %edi
	leal	(%r11,%rbx), %r12d
	subl	%ebx, %edi
	cmpl	%r11d, %r10d
	cmovg	%r12d, %edi
	movl	%edi, 4(%r9,%rcx)
	leaq	2(%rax), %rdi
	cmpq	%r8, %rdi
	jnb	.L54
	movl	8(%rsi,%rcx), %r11d
	movl	8(%rdx,%rcx), %ebx
	movl	%r11d, %edi
	leal	(%r11,%rbx), %r12d
	subl	%ebx, %edi
	cmpl	%r11d, %r10d
	cmovg	%r12d, %edi
	movl	%edi, 8(%r9,%rcx)
	leaq	3(%rax), %rdi
	cmpq	%r8, %rdi
	jnb	.L54
	movl	12(%rsi,%rcx), %r11d
	movl	12(%rdx,%rcx), %ebx
	movl	%r11d, %edi
	leal	(%r11,%rbx), %r12d
	subl	%ebx, %edi
	cmpl	%r11d, %r10d
	cmovg	%r12d, %edi
	movl	%edi, 12(%r9,%rcx)
	leaq	4(%rax), %rdi
	cmpq	%r8, %rdi
	jnb	.L54
	movl	16(%rsi,%rcx), %r11d
	movl	16(%rdx,%rcx), %ebx
	movl	%r11d, %edi
	leal	(%r11,%rbx), %r12d
	subl	%ebx, %edi
	cmpl	%r11d, %r10d
	cmovg	%r12d, %edi
	movl	%edi, 16(%r9,%rcx)
	leaq	5(%rax), %rdi
	cmpq	%r8, %rdi
	jnb	.L54
	movl	20(%rsi,%rcx), %r11d
	movl	20(%rdx,%rcx), %ebx
	movl	%r11d, %edi
	leal	(%r11,%rbx), %r12d
	subl	%ebx, %edi
	cmpl	%r11d, %r10d
	cmovg	%r12d, %edi
	addq	$6, %rax
	movl	%edi, 20(%r9,%rcx)
	cmpq	%r8, %rax
	jnb	.L54
	movl	24(%rsi,%rcx), %esi
	movl	24(%rdx,%rcx), %eax
	movl	%esi, %edx
	subl	%eax, %edx
	addl	%esi, %eax
	cmpl	%esi, %r10d
	cmovle	%edx, %eax
	movl	%eax, 24(%r9,%rcx)
	vzeroupper
	popq	%rbx
	popq	%r12
	popq	%rbp
	ret
	.p2align 4,,10
	.p2align 3
.L31:
	xorl	%eax, %eax
	.p2align 4,,10
	.p2align 3
.L28:
	movl	(%rsi,%rax,4), %edi
	movl	(%rdx,%rax,4), %r11d
	movl	%edi, %ecx
	leal	(%r11,%rdi), %ebx
	subl	%r11d, %ecx
	cmpl	%r10d, %edi
	cmovl	%ebx, %ecx
	movl	%ecx, (%r9,%rax,4)
	addq	$1, %rax
	cmpq	%rax, %r8
	jne	.L28
	popq	%rbx
	popq	%r12
	popq	%rbp
	ret
	.p2align 4,,10
	.p2align 3
.L54:
	vzeroupper
	popq	%rbx
	popq	%r12
	popq	%rbp
	ret
	.p2align 4,,10
	.p2align 3
.L57:
	ret
.L32:
	movq	%r8, %rcx
	xorl	%eax, %eax
	jmp	.L4
	.size	choose, .-choose
	.p2align 4
	.globl	add_where
	.type	add_where, @function
add_where:
	endbr64
	movl	%ecx, %r9d
	testq	%r8, %r8
	je	.L103
	leaq	-1(%r8), %rax
	cmpq	$14, %rax
	jbe	.L78
	movq	%r8, %r10
	vpbroadcastd	%ecx, %zmm1
	xorl	%eax, %eax
	xorl	%ecx, %ecx
	shrq	$4, %r10
	jmp	.L65
	.p2align 4,,10
	.p2align 3
.L64:
	addq	$1, %rcx
	addq	$64, %rax
	cmpq	%rcx, %r10
	je	.L104
.L65:
	vmovdqu32	(%rsi,%rax), %zmm0
	vpcmpd	$1, %zmm1, %zmm0, %k1
	kortestw	%k1, %k1
	je	.L64
	vmovdqu32	(%rdx,%rax), %zmm2{%k1}
	addq	$1, %rcx
	vpaddd	%zmm2, %zmm0, %zmm0
	vmovdqu32	%zmm0, (%rdi,%rax){%k1}
	addq	$64, %rax
	cmpq	%rcx, %r10
	jne	.L65
	.p2align 4,,10
	.p2align 3
.L104:
	movq	%r8, %rax
	andq	$-16, %rax
	testb	$15, %r8b
	je	.L102
.L63:
	movq	%r8, %rcx
	subq	%rax, %rcx
	leaq	-1(%rcx), %r10
	cmpq	$6, %r10
	jbe	.L67
	vmovdqu	(%rsi,%rax,4), %ymm0
	vpbroadcastd	%r9d, %ymm1
	vpcmpd	$1, %ymm1, %ymm0, %k1
	kortestb	%k1, %k1
	jne	.L105
.L68:
	movq	%rcx, %r10
	andq	$-8, %r10
	addq	%r10, %rax
	andl	$7, %ecx
	je	.L102
.L67:
	movl	(%rsi,%rax,4), %r10d
	leaq	0(,%rax,4), %rcx
	cmpl	%r9d, %r10d
	jl	.L106
.L70:
	leaq	1(%rax), %r10
	cmpq	%r8, %r10
	jnb	.L102
	movl	4(%rsi,%rcx), %r10d
	cmpl	%r10d, %r9d
	jg	.L107
.L71:
	leaq	2(%rax), %r10
	cmpq	%r8, %r10
	jnb	.L102
	movl	8(%rsi,%rcx), %r10d
	cmpl	%r10d, %r9d
	jg	.L108
.L72:
	leaq	3(%rax), %r10
	cmpq	%r8, %r10
	jnb	.L102
	movl	12(%rsi,%rcx), %r10d
	cmpl	%r10d, %r9d
	jle	.L73
	addl	12(%rdx,%rcx), %r10d
	movl	%r10d, 12(%rdi,%rcx)
.L73:
	leaq	4(%rax), %r10
	cmpq	%r8, %r10
	jnb	.L102
	movl	16(%rsi,%rcx), %r10d
	cmpl	%r10d, %r9d
	jle	.L74
	addl	16(%rdx,%rcx), %r10d
	movl	%r10d, 16(%rdi,%rcx)
.L74:
	leaq	5(%rax), %r10
	cmpq	%r8, %r10
	jnb	.L102
	movl	20(%rsi,%rcx), %r10d
	cmpl	%r10d, %r9d
	jle	.L75
	addl	20(%rdx,%rcx), %r10d
	movl	%r10d, 20(%rdi,%rcx)
.L75:
	addq	$6, %rax
	cmpq	%r8, %rax
	jnb	.L102
	movl	24(%rsi,%rcx), %eax
	cmpl	%eax, %r9d
	jle	.L102
	addl	24(%rdx,%rcx), %eax
	movl	%eax, 24(%rdi,%rcx)
	vzeroupper
	ret
	.p2align 4,,10
	.p2align 3
.L102:
	vzeroupper
.L103:
	ret
	.p2align 4,,10
	.p2align 3
.L106:
	addl	(%rdx,%rax,4), %r10d
	movl	%r10d, (%rdi,%rax,4)
	jmp	.L70
	.p2align 4,,10
	.p2align 3
.L107:
	addl	4(%rdx,%rcx), %r10d
	movl	%r10d, 4(%rdi,%rcx)
	jmp	.L71
	.p2align 4,,10
	.p2align 3
.L108:
	addl	8(%rdx,%rcx), %r10d
	movl	%r10d, 8(%rdi,%rcx)
	jmp	.L72
	.p2align 4,,10
	.p2align 3
.L105:
	vmovdqu32	(%rdx,%rax,4), %ymm1{%k1}{z}
	vpaddd	%ymm1, %ymm0, %ymm0
	vmovdqu32	%ymm0, (%rdi,%rax,4){%k1}
	jmp	.L68
.L78:
	xorl	%eax, %eax
	jmp	.L63
	.size	add_where, .-add_where
	.ident	"GCC: (Ubuntu 13.3.0-6ubuntu2~24.04.2) 13.3.0"
	.section	.note.GNU-stack,"",@progbits
	.section	.note.gnu.property,"a"
	.align 8
	.long	1f - 0f
	.long	4f - 1f
	.long	5
0:
	.string	"GNU"
1:
	.align 8
	.long	0xc0000002
	.long	3f - 2f
2:
	.long	0x3
3:
	.align 8
4:
