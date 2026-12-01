# On-demand environment setup scripts

These Windows setup scripts belonged to the docx, pdf and xlsx skills. They download
fonts and tools and write per-user registry entries, and are run with
`-ExecutionPolicy Bypass`. Bundled in the installer, that pattern can trigger
Microsoft Defender heuristics, so since 2026-12-02 they are not shipped. Each skill's
`env_setup/setup.md` tells the agent to download the script from here only when the
dependency check fails and the user agrees.
