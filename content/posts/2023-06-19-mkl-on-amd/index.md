---
title: Optimizing MKL Performance on AMD CPUs
date: 2023-06-19
slug: 2023-06-19-mkl-on-amd
tags:
  - hpc
  - mkl
  - amd
  - linux
---

## The Problem

My lab has a few AMD EPYC 7713 servers. We bought them because some people in the group run very CPU-heavy programs (I don't know what the workloads are or why they can't run on a GPU, and I don't have the energy to sort them out one by one), and AMD's high core counts are a great fit for that.

Nice as AMD processors are, though, they bring an extra problem in a deep learning lab: the NumPy and PyTorch that Anaconda installs both use MKL as their BLAS implementation by default, and MKL's library functions are also the hot spots in most CPU-heavy programs. But **MKL checks whether it's running on an Intel CPU, and if it isn't, you get none of the optimizations.**

This being a deep learning lab, few people have the HPC background to build suitable versions of NumPy and PyTorch themselves, and it's hard for them to move off Anaconda, so the MKL dependency is hard to get rid of. What I needed was a solution that is **transparent to ordinary users**.

## The Solution

Search around and you'll find a widely circulated fix: set the environment variable `MKL_DEBUG_CPU_TYPE=5`. It used to work, but **it no longer does on MKL 2020 and later**.

In the end I found a cleverer solution [here](https://documentation.sigma2.no/jobs/mkl.html).

MKL calls a function named `mkl_serv_intel_cpu_true()` to check whether it's running on an Intel CPU. Give it a fake `mkl_serv_intel_cpu_true()` that always returns `1`, and MKL is fooled into thinking it is.

We can do that with Linux's **`LD_PRELOAD` mechanism**. The shared library that `LD_PRELOAD` points to gets the highest loading priority, so if we compile our own `mkl_serv_intel_cpu_true()` into an `so` file and point `LD_PRELOAD` at it, our version of the function gets loaded first.

> I've often heard of `LD_PRELOAD` being used for library function hijacking attacks. Here the same trick gets put to good use.

## Implementation

Create `mkl_trick.c`:

```c
int mkl_serv_intel_cpu_true() {
    return 1;
}
```

Compile it with `gcc -shared -fPIC -o libmkl_trick.so mkl_trick.c` and copy the resulting `libmkl_trick.so` to `/usr/local/lib`.

Add the following to the shell's system-wide startup file:

```bash
export MKL_DEBUG_CPU_TYPE=5  # for compatibility with older MKL versions
export MKL_ENABLE_INSTRUCTIONS=AVX2  # optional, tells MKL it can use AVX2
export LD_PRELOAD=/usr/local/lib/libmkl_trick.so
```

Some of my labmates use Bash and others use Zsh, so both need the change:

- Bash: create `/etc/profile.d/mkl.sh` with the lines above
- Zsh: add them to `/etc/zsh/zshenv`

## References

- [https://documentation.sigma2.no/jobs/mkl.html](https://documentation.sigma2.no/jobs/mkl.html)
