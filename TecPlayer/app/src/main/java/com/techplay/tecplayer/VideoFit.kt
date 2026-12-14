package com.techplay.tecplayer

/**
 * Um TextureView estica o vídeo até o tamanho da área. Estas escalas aplicam a escolha do usuário para a área:
 * "fill" preenche cortando as bordas (padrão), "contain" mostra inteiro e "stretch" deixa esticado.
 */
fun videoScale(fit: String, viewWidth: Int, viewHeight: Int, videoWidth: Int, videoHeight: Int): Pair<Float, Float> {
    if (fit == "stretch" || viewWidth <= 0 || viewHeight <= 0 || videoWidth <= 0 || videoHeight <= 0) return 1f to 1f
    val byWidth = viewWidth.toFloat() / videoWidth
    val byHeight = viewHeight.toFloat() / videoHeight
    val scale = if (fit == "contain") minOf(byWidth, byHeight) else maxOf(byWidth, byHeight)
    return (videoWidth * scale / viewWidth) to (videoHeight * scale / viewHeight)
}
