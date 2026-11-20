# Custom NSIS hooks for QuickVerse
# A versao anterior e substituida pelo proprio instalador do electron-builder, que
# mantem os dados do utilizador (notas, destaques, documentos). Ao desinstalar, os
# dados so sao apagados se o utilizador confirmar (ver customUnInstall, abaixo).

# QuickWord (Modulo 2): atalhos proprios, com icone proprio.
# Abrem o mesmo executavel com --quickword. O AppUserModelID faz com que o
# QuickWord apareca na barra de tarefas como programa separado do QuickVerse.
!macro customInstall
  CreateShortCut "$DESKTOP\QuickWord.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--quickword" "$INSTDIR\resources\quickword-app.ico" 0 "" "" "QuickWord"
  WinShell::SetLnkAUMI "$DESKTOP\QuickWord.lnk" "com.quickverse.quickword"
  CreateShortCut "$SMPROGRAMS\QuickWord.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--quickword" "$INSTDIR\resources\quickword-app.ico" 0 "" "" "QuickWord"
  WinShell::SetLnkAUMI "$SMPROGRAMS\QuickWord.lnk" "com.quickverse.quickword"
!macroend

!macro customUnInstall
  # Dados do utilizador (%APPDATA%\QuickVerse): so se apagam se a pessoa disser que sim.
  # Numa atualizacao (isUpdated) ou numa desinstalacao silenciosa (/SD IDNO) ficam sempre.
  ${ifNot} ${isUpdated}
    ${if} $LANGUAGE == 1046
    ${orIf} $LANGUAGE == 2070
      StrCpy $R8 "Apagar também os seus dados do QuickVerse (favoritos, notas, marcadores, documentos, sermões e planos)?$\r$\n$\r$\nEscolha Não para os manter: se reinstalar o QuickVerse, eles voltam a aparecer."
    ${elseIf} $LANGUAGE == 1034
    ${orIf} $LANGUAGE == 3082
      StrCpy $R8 "¿Borrar también sus datos de QuickVerse (favoritos, notas, resaltados, documentos, sermones y planes)?$\r$\n$\r$\nElija No para conservarlos: si reinstala QuickVerse, volverán a aparecer."
    ${else}
      StrCpy $R8 "Also delete your QuickVerse data (favorites, notes, highlights, documents, sermons and plans)?$\r$\n$\r$\nChoose No to keep it: if you reinstall QuickVerse, it will be there again."
    ${endIf}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$R8" /SD IDNO IDNO keepUserData
      ${if} $installMode == "all"
        SetShellVarContext current
      ${endif}
      RMDir /r "$APPDATA\${APP_FILENAME}"
      !ifdef APP_PRODUCT_FILENAME
        RMDir /r "$APPDATA\${APP_PRODUCT_FILENAME}"
      !endif
      !ifdef APP_PACKAGE_NAME
        RMDir /r "$APPDATA\${APP_PACKAGE_NAME}"
      !endif
      ${if} $installMode == "all"
        SetShellVarContext all
      ${endif}
    keepUserData:
  ${endIf}

  WinShell::UninstShortcut "$DESKTOP\QuickWord.lnk"
  Delete "$DESKTOP\QuickWord.lnk"
  WinShell::UninstShortcut "$SMPROGRAMS\QuickWord.lnk"
  Delete "$SMPROGRAMS\QuickWord.lnk"
!macroend
