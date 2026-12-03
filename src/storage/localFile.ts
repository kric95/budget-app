/** Lokal fil – til udvikling og som nødløsning. Se PLAN.md 9.4. */

export async function readLocalFile(file: File): Promise<unknown> {
  const text = await file.text()
  return JSON.parse(text.replace(/^﻿/, ''))
}

/** Henter en tekst som fil i browseren. */
export function downloadText(text: string, fileName: string, type = 'application/json'): void {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
