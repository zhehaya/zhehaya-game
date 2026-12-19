"""Optional local memory guard for trusted stdio bots. No third-party modules."""
import os
import sys


def windows_job(limit):
    import ctypes as c
    from ctypes import wintypes as wt
    from subprocess import call

    size = c.c_size_t

    class Basic(c.Structure):
        _fields_ = [
            ("per_process", c.c_int64),
            ("per_job", c.c_int64),
            ("flags", wt.DWORD),
            ("minimum_working_set", size),
            ("maximum_working_set", size),
            ("active_process_limit", wt.DWORD),
            ("affinity", size),
            ("priority", wt.DWORD),
            ("scheduling_class", wt.DWORD),
        ]

    class Extended(c.Structure):
        _fields_ = [
            ("basic", Basic),
            ("io_counters", c.c_uint64 * 6),
            ("process_limit", size),
            ("job_limit", size),
            ("peak_process", size),
            ("peak_job", size),
        ]

    kernel = c.WinDLL("kernel32", use_last_error=True)
    kernel.CreateJobObjectW.argtypes = [c.c_void_p, wt.LPCWSTR]
    kernel.CreateJobObjectW.restype = wt.HANDLE
    kernel.SetInformationJobObject.argtypes = [wt.HANDLE, c.c_int, c.c_void_p, wt.DWORD]
    kernel.AssignProcessToJobObject.argtypes = [wt.HANDLE, wt.HANDLE]
    kernel.GetCurrentProcess.restype = wt.HANDLE
    job = kernel.CreateJobObjectW(None, None)
    info = Extended()
    # JOB_OBJECT_LIMIT_JOB_MEMORY and JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE.
    info.basic.flags = 0x200 | 0x2000
    info.job_limit = limit
    if not job or not kernel.SetInformationJobObject(job, 9, c.byref(info), c.sizeof(info)):
        raise c.WinError(c.get_last_error())
    # Keep the job handle in the wrapper only. Child processes inherit the job.
    if not kernel.AssignProcessToJobObject(job, kernel.GetCurrentProcess()):
        raise c.WinError(c.get_last_error())
    sys.exit(call(sys.argv[2:], shell=False))


if __name__ == "__main__":
    limit = int(sys.argv[1]) * 1024 * 1024
    if os.name == "nt":
        windows_job(limit)
    else:
        import resource
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
        os.execvp(sys.argv[2], sys.argv[2:])
