package com.techplay.tecplayer

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.security.MessageDigest

/**
 * Cópia local da playlist atual, para a TV continuar exibindo sem internet.
 * Sem dependência de Android para poder ser testada no computador.
 */
class OfflineStore(
    private val root: File,
    private val minFreeBytes: Long = 0L,
    private val clock: () -> Long = System::currentTimeMillis
) {
    private val mediaDir = File(root, "media").apply { mkdirs() }
    private val manifestFile = File(root, "manifest.json")
    private val manifestBackupFile = File(root, "manifest.json.bak")

    /** Construtor secundário para compatibilidade direta com chamadas (root) { clock }. */
    constructor(root: File, clock: () -> Long) : this(root, 0L, clock)

    fun file(key: String): File? = File(mediaDir, key).takeIf { it.isFile && it.length() > 0L }

    /**
     * Grava em arquivo temporário com fsync e validação opcional de SHA-256 (defesa contra Captive Portal).
     * Só vira definitivo se o download terminar inteiro e íntegro.
     */
    @JvmOverloads
    fun save(key: String, input: InputStream, expectedBytes: Long, expectedSha256: String? = null): File {
        mediaDir.mkdirs()
        if (minFreeBytes > 0L) {
            val needed = minFreeBytes + expectedBytes.coerceAtLeast(0L)
            if (mediaDir.usableSpace in 1L until needed) {
                throw IOException("Espaço livre insuficiente para armazenar a mídia offline")
            }
        }
        val target = File(mediaDir, key)
        val partial = File(mediaDir, "$key$PARTIAL")
        val normalizedExpectedSha = expectedSha256?.trim()?.lowercase()?.takeIf { SHA256_REGEX.matches(it) }
        val digest = if (normalizedExpectedSha != null) MessageDigest.getInstance("SHA-256") else null
        try {
            var written = 0L
            val buffer = ByteArray(16 * 1024)
            FileOutputStream(partial).use { output ->
                while (true) {
                    val read = input.read(buffer)
                    if (read <= 0) break
                    output.write(buffer, 0, read)
                    digest?.update(buffer, 0, read)
                    written += read
                }
                output.flush()
                runCatching { output.fd.sync() }
            }
            if (expectedBytes >= 0 && written != expectedBytes) {
                throw IOException("Download incompleto: $written de $expectedBytes bytes")
            }
            if (written <= 0L) {
                throw IOException("Arquivo de mídia vazio")
            }
            if (normalizedExpectedSha != null && digest != null) {
                val actualSha = digest.digest().joinToString("") { "%02x".format(it) }
                if (actualSha != normalizedExpectedSha) {
                    throw IOException("Integridade SHA-256 inválida (possível portal cativo ou arquivo corrompido)")
                }
            }
            if (!partial.renameTo(target)) {
                if (target.isFile) target.delete()
                if (!partial.renameTo(target) && !target.isFile) {
                    throw IOException("Não foi possível gravar a mídia")
                }
            }
            return target
        } finally {
            partial.delete()
        }
    }

    /** Remove mídias obsoletas preservando arquivos em download (.part). */
    fun prune(keep: Set<String>) {
        mediaDir.listFiles()?.forEach { candidate ->
            if (candidate.name.endsWith(PARTIAL)) return@forEach
            if (candidate.name !in keep) candidate.delete()
        }
    }

    /** Limpa manifesto e todas as mídias armazenadas (usado ao desautorizar o aparelho). */
    fun clearAll() {
        clearManifest()
        mediaDir.listFiles()?.forEach { it.delete() }
    }

    /** Chamar a cada resposta do servidor: grava com fsync e mantém .bak para sobreviver a quedas de energia. */
    fun saveManifest(json: String) {
        manifestFile.parentFile?.mkdirs()
        val partial = File(manifestFile.parentFile, manifestFile.name + PARTIAL)
        FileOutputStream(partial).use { output ->
            output.write(json.toByteArray(Charsets.UTF_8))
            output.flush()
            runCatching { output.fd.sync() }
        }
        if (manifestFile.isFile) {
            runCatching { manifestFile.copyTo(manifestBackupFile, overwrite = true) }
            manifestFile.delete()
        }
        if (!partial.renameTo(manifestFile)) throw IOException("Não foi possível gravar a playlist")
        val now = clock()
        manifestFile.setLastModified(now)
        if (manifestBackupFile.isFile) manifestBackupFile.setLastModified(now)
    }

    /** Renova o prazo offline sem precisar regravar o conteúdo (ex.: resposta HTTP 304 Not Modified). */
    fun touchManifest() {
        val now = clock()
        if (manifestFile.isFile) manifestFile.setLastModified(now)
        if (manifestBackupFile.isFile) manifestBackupFile.setLastModified(now)
    }

    fun loadManifest(): String? {
        val primary = readValidManifest(manifestFile)
        if (primary != null) return primary
        return readValidManifest(manifestBackupFile)
    }

    private fun readValidManifest(file: File): String? {
        if (!file.isFile || file.length() <= 0L) return null
        val age = clock() - file.lastModified()
        if (age > MAX_OFFLINE_MILLIS) return null
        return runCatching { file.readText(Charsets.UTF_8) }.getOrNull()?.takeIf { it.isNotBlank() }
    }

    fun clearManifest() {
        manifestFile.delete()
        manifestBackupFile.delete()
    }

    companion object {
        const val MAX_OFFLINE_MILLIS = 30L * 24 * 60 * 60 * 1000
        const val DEFAULT_MIN_FREE_BYTES = 64L * 1024 * 1024
        private const val PARTIAL = ".part"
        private val SHA256_REGEX = Regex("^[0-9a-f]{64}$")

        /** O hash enviado pelo servidor muda quando o arquivo é substituído. */
        fun key(sha256: String, mediaId: String): String {
            val source = sha256.ifBlank { "id:$mediaId" }
            return MessageDigest.getInstance("SHA-256").digest(source.toByteArray())
                .joinToString("") { "%02x".format(it) }
        }
    }
}
