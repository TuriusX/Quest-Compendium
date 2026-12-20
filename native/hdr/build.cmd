@echo off
setlocal
cd /d "%~dp0"
if not exist ..\..\scratchpad\hdr mkdir ..\..\scratchpad\hdr
set "OUT=..\..\scratchpad\hdr"
fxc /nologo /O3 /T vs_5_0 /E fullScreen /Fh "%OUT%\tri.h" /Vn vert convert.hlsl || exit /b 1
fxc /nologo /O3 /T ps_5_0 /E convertFrame /Fh "%OUT%\convert.h" /Vn pixel convert.hlsl || exit /b 1
cl /nologo /std:c++17 /EHsc /W4 /O2 /MT /DUNICODE /D_UNICODE /I"%OUT%" /Fo"%OUT%\capture.obj" /Fe"%OUT%\HdrCapture.exe" capture.cpp /link /DYNAMICBASE /NXCOMPAT dxgi.lib d3d11.lib windowscodecs.lib ole32.lib user32.lib || exit /b 1
