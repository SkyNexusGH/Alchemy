; Removes what Athanor registers so Windows lists it as a web browser (src/main/defaultbrowser.ts),
; including the entries from when it was called Alchemy or Ovyra.
!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\AthanorHTML"
  DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Athanor"
  DeleteRegValue HKCU "Software\RegisteredApplications" "Athanor"
  DeleteRegKey HKCU "Software\Classes\OvyraHTML"
  DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Ovyra"
  DeleteRegValue HKCU "Software\RegisteredApplications" "Ovyra"
  DeleteRegKey HKCU "Software\Classes\AlchemyHTML"
  DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Alchemy"
  DeleteRegValue HKCU "Software\RegisteredApplications" "Alchemy"
!macroend
