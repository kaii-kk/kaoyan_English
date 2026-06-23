' hide-run.vbs — 在隐藏窗口中运行 node index.js，输出重定向到 server.log
' 用法: wscript hide-run.vbs <working-dir>
'
' 第三个参数 WindowStyle = 0 表示隐藏窗口
' 第三个参数 bWaitOnReturn = False 表示 wscript 不等待 node 结束
' 第二个参数中的 cmd /c 用于把工作目录切换到 working-dir，然后启动 node
' 输出重定向到 working-dir\server.log，方便排查错误

Option Explicit

Dim args, sh, workDir, logPath
Set args = WScript.Arguments

If args.Count < 1 Then
  WScript.Echo "Usage: wscript hide-run.vbs <working-dir>"
  WScript.Quit 1
End If

workDir = args(0)
logPath = workDir & "\server.log"

Set sh = CreateObject("WScript.Shell")
' 0 = 隐藏窗口 ; False = 立即返回（不阻塞 wscript）
sh.Run "cmd /c cd /d """ & workDir & """ && node index.js > """ & logPath & """ 2>&1", 0, False
