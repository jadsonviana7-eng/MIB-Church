Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

dir = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = dir

nodeCmd = "node"
If fso.FileExists("C:\Program Files\nodejs\node.exe") Then
  nodeCmd = "C:\Program Files\nodejs\node.exe"
End If

shell.Run """" & nodeCmd & """ """ & dir & "\holyrics-bridge.mjs""", 0, False
