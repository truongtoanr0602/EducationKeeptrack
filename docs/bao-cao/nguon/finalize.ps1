param([string]$In, [string]$OutDocx, [string]$OutPdf)
# Opens the generated docx in Word, refreshes TOC / lists of figures and tables, saves docx and PDF.
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
  $doc = $word.Documents.Open($In, $false, $false)
  $doc.Repaginate()
  foreach ($t in $doc.TablesOfContents) { $t.Update() }
  $doc.Fields.Update() | Out-Null
  foreach ($t in $doc.TablesOfContents) { $t.Update() }
  $doc.SaveAs2($OutDocx, 16)
  $doc.ExportAsFixedFormat($OutPdf, 17)
  $pages = $doc.ComputeStatistics(2)
  "pages=$pages"
  $doc.Close($false)
} finally {
  $word.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null
}
