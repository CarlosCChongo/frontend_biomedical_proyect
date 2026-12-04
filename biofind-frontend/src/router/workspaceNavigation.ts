const homeLink = { label: 'Inicio', to: { name: 'home' } }
const extractionLink = { label: 'Extracción', to: { name: 'extraction' } }

export function workspaceNavigation(showExtraction: boolean) {
  return showExtraction ? [homeLink, extractionLink] : [homeLink]
}
