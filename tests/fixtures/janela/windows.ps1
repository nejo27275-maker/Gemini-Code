# A janela dos testes de verdade no Windows (tests/computadorDeVerdade.test.js): um campo, um campo de senha e um botão que grava o que foi escrito.
param([string]$Saida)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$j = New-Object System.Windows.Forms.Form
$j.Text = 'Cadastro do teste'; $j.StartPosition = 'Manual'; $j.Location = New-Object System.Drawing.Point 160, 120; $j.ClientSize = New-Object System.Drawing.Size 420, 200
$l1 = New-Object System.Windows.Forms.Label; $l1.Text = 'Nome'; $l1.Location = New-Object System.Drawing.Point 20, 24
$nome = New-Object System.Windows.Forms.TextBox; $nome.AccessibleName = 'Nome'; $nome.Location = New-Object System.Drawing.Point 140, 20; $nome.Width = 250
$l2 = New-Object System.Windows.Forms.Label; $l2.Text = 'Senha'; $l2.Location = New-Object System.Drawing.Point 20, 64
$senha = New-Object System.Windows.Forms.TextBox; $senha.AccessibleName = 'Senha'; $senha.UseSystemPasswordChar = $true; $senha.Location = New-Object System.Drawing.Point 140, 60; $senha.Width = 250
$b = New-Object System.Windows.Forms.Button; $b.Text = 'Enviar'; $b.Location = New-Object System.Drawing.Point 290, 140; $b.Size = New-Object System.Drawing.Size 100, 32
$b.Add_Click({ [IO.File]::WriteAllText($Saida, $nome.Text, (New-Object Text.UTF8Encoding $false)) })
$j.Controls.AddRange(@($nome, $senha, $b, $l1, $l2))
[void]$j.ShowDialog()
