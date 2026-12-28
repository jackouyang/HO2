# HO2 Agent 1.6

The [1.6 publishing guide](V1.6-Publishing.md) covers automatic section planning, disciplinary search through the ACL Anthology, evidence checks and local HTML, PDF and BibTeX export.

HO2 is a local-first desktop agent for working on code, files and research. The Windows application has a Chinese interface. A separate browser interface runs the research workspace on the same computer as your model server.

[中文快速上手](desktop/README.zh.md) · [Research and Apple silicon guide](V1.4-Research.md) · [Browser acceptance tests](desktop/JOURNEY.zh.md)

## Start with research

Use Node.js 24, Python 3.11–3.13 with pip, and a local model server exposing OpenAI-compatible model listing and chat endpoints. The portable interface expects an unauthenticated loopback server. From the repository root, run the following commands on macOS.

```sh
python3 -I -B desktop/setup-research.py
node desktop/portable.mjs 1234
```

On Windows use `python` in place of `python3`. Replace 1234 with your model server port. Open the private link printed by Node on the same device. Keep the service running for scheduled tasks. The optional setup downloads Python dependencies, the quantized multilingual MiniLM encoder and tokenizer into `.qset-local/v14`. Without those components keyword retrieval remains available.

* Choose **公开学术研究** to send search terms to public scholarly indexes. HO2 plans queries, screens abstracts and drafts a cited summary.
* Choose **只查本项目文献库** to work with documents you import. Use **建立完整向量索引** for a large local collection. The encoder runs on CPU and BM25 and vector ranks are fused.
* In **资源与额度**, choose the hardware profile. Presets include 8–12 GB graphics cards and 16 GB Apple silicon machines. Actual model memory use depends on your inference server.
* Install declarative JSON templates in **技能与插件**. An [example](desktop/example-research-plugin.json) ships with the source.

For a longer review choose **全文研究 · 开放 PDF**. HO2 searches OpenAlex, falls back to Crossref if the service is unavailable, downloads accessible papers, checks metadata and links claims to PDF pages. See the [1.5 full-text research guide](V1.5-Full-Text.md). Reports are drafts. Check important statements against the original publication.

### MacBook Air M1 with 16 GB

Use the portable browser app and the two commands above. Start with native ARM64 Node.js 24, Python 3.12 with pip and a local server running one quantized 4B–8B model at a 4,096-token context. The server must keep the model loaded. Check that `node -p process.arch` prints `arm64`. Under **资源与额度**, check for **Apple 16 GB**. This profile runs one job at a time with two CPU threads for embedding and up to six papers in full-text mode. It cannot limit an external server’s memory allocation. Reduce the model size if memory pressure rises.

The research preset was tested with simulated hardware and the Python dependencies were checked for macOS 14 ARM64. Physical M1 performance is unverified. The Windows desktop host and Windows automation features require Windows.

## Build the Windows desktop

This version uses **F:** for the Windows workspace, application data and managed project paths. Clone to a writable subfolder there. Install Node.js 24 with npm, PowerShell 7, the .NET Framework 4.x compiler and WebView2 Runtime. The build fetches the pinned WebView2 SDK and verifies its hash.

```powershell
npm ci --ignore-scripts
pwsh -NoProfile -File desktop/build.ps1
npm test
& ".\HO2 Agent.exe"
```

The desktop can connect to a running local model. The legacy automatic loader depends on compatible Studio profiles and binaries. Advanced coding workflows use DSH. Browser tests need Edge or Chrome. Office automation requires the corresponding desktop applications. An optional Windows review can use a locally signed-in Codex or Claude Code CLI after explicit authorization. Daily request and input limits do not cap provider charges.

The test command covers the core regression suite. Install the research components first to exercise real semantic retrieval. Live research and interactive automation tests are separate. Run `pwsh -NoProfile -File desktop/package.ps1` after the build for a local Windows archive or `python -I -B desktop/package-research.py` for a portable research archive.

## Data and trust

Local history, extracted text, drafts, indexes and logs are stored in plaintext under `.qset-local`. Keep this directory private. Review project scripts before allowing execution or computer control. Project tests can execute code and may have network access. Only enable these features in trusted workspaces.

This source tree excludes personal data, benchmark runs, weights, installed dependencies and application binaries. The included browser renderer uses third-party components. See [component license notices](desktop/licenses).
