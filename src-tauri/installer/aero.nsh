; Shared Vista-style paper, type and navigation for the native Tauri wizard.
!define MUI_BGCOLOR "E5F6FA"
!define MUI_TEXTCOLOR "123D53"
!define MUI_HEADERIMAGE_RIGHT
!define MUI_WELCOMEPAGE_TITLE "$(BlindfoldWelcome)"
!define MUI_WELCOMEPAGE_TEXT "$(BlindfoldIntro)"
!define MUI_FINISHPAGE_TITLE "$(BlindfoldReady)"
!define MUI_PAGE_CUSTOMFUNCTION_SHOW BlindfoldWelcomeShow
!define MUI_PAGE_CUSTOMFUNCTION_DESTROYED BlindfoldWelcomeClosed
SetFont "Segoe UI" 9

Var AeroWaterImage
Var AeroWaterBitmap
Function BlindfoldWelcomeShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\aero-water.bmp" "${__FILEDIR__}\aero-water.bmp"
  ${NSD_CreateBitmap} 119u 111u 192u 64u ""
  Pop $AeroWaterImage
  System::Call 'user32::SetWindowPos(p $AeroWaterImage, p 0, i 0, i 0, i 0, i 0, i 19)'
  ${NSD_SetStretchedImage} $AeroWaterImage "$PLUGINSDIR\aero-water.bmp" $AeroWaterBitmap
FunctionEnd

Function BlindfoldWelcomeClosed
  ${NSD_FreeImage} $AeroWaterBitmap
FunctionEnd

LangString BlindfoldWelcome 1049 "Добро пожаловать в BLINDFOLD"
LangString BlindfoldIntro 1049 "Close your eyes. Open your ears.$\r$\n$\r$\nУстановите плеер для своей музыкальной коллекции. На следующем шаге можно выбрать папку для BLINDFOLD."
LangString BlindfoldReady 1049 "BLINDFOLD готов к работе"
LangString BlindfoldWelcome 1033 "Welcome to BLINDFOLD"
LangString BlindfoldIntro 1033 "Close your eyes. Open your ears.$\r$\n$\r$\nInstall the player for your music collection. Continue to choose where to install BLINDFOLD."
LangString BlindfoldReady 1033 "BLINDFOLD is ready"
