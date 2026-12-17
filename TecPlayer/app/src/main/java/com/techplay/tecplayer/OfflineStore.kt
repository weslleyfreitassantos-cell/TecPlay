package com.techplay.tecplayer

import java.io.File
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest

/**
 * Cópia local da playlist atual, para a TV continuar exibindo sem internet.
 * Sem dependência de Android para poder ser testada no computador.
 */
class OfflineStore(root: File, private val clock: () -> Long = System::currentTimeMillis) {
    private val mediaDir = File(root, "media").apply { mkdirs() }
    private val manifestFile = File(root, "manifest.json")

    fun file(key: String): File? = File(mediaDir, key).takeIf { it.isFile }

    fun mediaBytes(): Long = mediaDir.listFiles()?.filter { it.isFile }?.sumOf { it.length() } ?: 0L

    /** Called on the download executor after outstanding writes have finished. */
    fun clearMedia() {
        mediaDir.listFiles()?.filter { it.isFile }?.forEach { it.delete() }
    }

    /** Grava em arquivo temporário; só vira definitivo se o download terminar inteiro. */
    fun save(key: String, input: InputStream, expectedBytes: Long): File {
        val target = File(mediaDir, key)
        val partial = File(mediaDir, "$key$PARTIAL")
        mediaDir.mkdirs()
        try {
            val written = partial.outputStream().use { output -> input.copyTo(output) }
            if (expectedBytes >= 0 && written != expectedBytes) {
                throw IOException("Download incompleto: $written de $expectedBytes bytes")
            }
            if (!partial.renameTo(target) && !target.isFile) throw IOException("Não foi possível gravar a mídia")
            return target
        } finally {
            partial.delete()
        }
    }

    fun prune(keep: Set<String>) {
        mediaDir.listFiles()?.filter { it.name !in keep }?.forEach { it.delete() }
    }

    /** Chamar a cada resposta do servidor: a data do arquivo renova o prazo sem internet. */
    fun saveManifest(json: String) {
        val partial = File(manifestFile.parentFile, manifestFile.name + PARTIAL)
        partial.writeText(json)
        manifestFile.delete()
        if (!partial.renameTo(manifestFile)) throw IOException("Não foi possível gravar a playlist")
        manifestFile.setLastModified(clock())
    }

    fun loadManifest(): String? {
        if (!manifestFile.isFile) return null
        if (clock() - manifestFile.lastModified() > MAX_OFFLINE_MILLIS) return null
        return manifestFile.readText()
    }

    fun clearManifest() {
        manifestFile.delete()
    }

    companion object {
        const val MAX_OFFLINE_MILLIS = 30L * 24 * 60 * 60 * 1000
        private const val PARTIAL = ".part"

        /** O hash enviado pelo servidor muda quando o arquivo é substituído. */
        fun key(sha256: String, mediaId: String): String {
            val source = sha256.ifBlank { "id:$mediaId" }
            return MessageDigest.getInstance("SHA-256").digest(source.toByteArray())
                .joinToString("") { "%02x".format(it) }
        }
    }
}
