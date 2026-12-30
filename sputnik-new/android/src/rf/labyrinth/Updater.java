package rf.labyrinth;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.Map;

// Обновление игры без переустановки. Чистая Java без Android, поэтому проверяется и на компьютере (android/test).
// version.txt — номер версии, адрес обновлений и контрольные суммы всех файлов (пишет tools/release.py).
// Игра берётся из files/www (скачанная), если она новее вшитой в APK. Адрес следующего обновления берётся из текущей версии, так что его можно сменить обычным обновлением.
class Updater {
    interface Baked { InputStream open(String path) throws IOException; }
    interface Progress { void at(int percent); }

    static class Manifest {
        int version; byte[] raw; String url = "", date = "", notes = ""; final Map<String, String> files = new LinkedHashMap<>();
    }

    private final File live, fresh, trial;
    private final Baked baked;
    private Manifest now;
    private boolean local;

    Updater(File dir, Baked baked) throws IOException {
        this.baked = baked; live = new File(dir, "www"); fresh = new File(dir, "www_new"); trial = new File(dir, "trial");
        // Прошлый запуск после обновления не дошёл до меню: обновление сломано, возвращаемся к вшитой версии.
        if (trial.exists()) { wipe(live); trial.delete(); }
        wipe(fresh); choose();
    }

    private void choose() throws IOException {
        now = parse(read(baked.open("version.txt"))); local = false;
        File f = new File(live, "version.txt");
        if (f.exists()) try { Manifest m = parse(read(new FileInputStream(f))); if (m.version > now.version) { now = m; local = true; } } catch (IOException e) { local = false; }
        if (!local) wipe(live);
    }

    Manifest current() { return now; }
    InputStream open(String path) throws IOException { check(path); return local ? new FileInputStream(new File(live, path)) : baked.open(path); }
    void started() { trial.delete(); }          // игра после обновления открылась

    // Новая версия или null, если стоит последняя.
    Manifest look() throws IOException {
        Manifest m = parse(fetch(now.url + "version.txt?t=" + System.currentTimeMillis())); return m.version > now.version ? m : null;
    }

    void install(Manifest m, Progress p) throws IOException {
        wipe(fresh); int i = 0;
        for (Map.Entry<String, String> e : m.files.entrySet()) {
            String path = e.getKey(), sum = e.getValue(); byte[] data = null;
            if (sum.equals(now.files.get(path))) { data = read(open(path)); if (!sum.equals(sha(data))) data = null; }          // файл не менялся — берём свой
            if (data == null) data = fetch(now.url + path + "?v=" + m.version);
            if (!sum.equals(sha(data))) throw new IOException("не совпала сумма: " + path);
            write(new File(fresh, path), data); p.at(++i * 100 / m.files.size());
        }
        write(new File(fresh, "version.txt"), m.raw);
        // Метка ставится до замены: если дальше что-то пойдёт не так, следующий запуск вернёт вшитую версию.
        write(trial, new byte[]{1}); wipe(live);
        if (!fresh.renameTo(live)) throw new IOException("не удалось заменить файлы");
        choose();
    }

    static Manifest parse(byte[] raw) throws IOException {
        Manifest m = new Manifest(); m.raw = raw;
        for (String line : new String(raw, "UTF-8").split("\n")) {
            if (line.startsWith("version=")) try { m.version = Integer.parseInt(line.substring(8).trim()); } catch (NumberFormatException e) { throw new IOException("плохая версия"); }
            else if (line.startsWith("url=")) m.url = line.substring(4).trim();
            else if (line.startsWith("date=")) m.date = line.substring(5).trim();
            else if (line.startsWith("notes=")) m.notes = line.substring(6).trim();
            else if (line.startsWith("file=")) { String[] a = line.substring(5).trim().split(" ", 2); if (a.length != 2) throw new IOException("плохая строка"); check(a[1]); m.files.put(a[1], a[0]); }
        }
        if (m.version <= 0 || !m.url.startsWith("https://") || !m.files.containsKey("index.html")) throw new IOException("не похоже на обновление"); return m;
    }

    private static void check(String p) throws IOException { if (!p.matches("[\\w./-]+") || p.contains("..") || p.startsWith("/")) throw new IOException("плохой путь"); }

    private static byte[] fetch(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection(); c.setConnectTimeout(15000); c.setReadTimeout(20000); c.setUseCaches(false);
        try { if (c.getResponseCode() != 200) throw new IOException("ответ " + c.getResponseCode()); return read(c.getInputStream()); } finally { c.disconnect(); }
    }

    static byte[] read(InputStream in) throws IOException {
        try (InputStream i = in) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n; while ((n = i.read(b)) > 0) o.write(b, 0, n); return o.toByteArray(); }
    }
    private static void write(File f, byte[] data) throws IOException { File d = f.getParentFile(); if (!d.isDirectory() && !d.mkdirs()) throw new IOException("нет места"); try (FileOutputStream o = new FileOutputStream(f)) { o.write(data); } }
    private static void wipe(File f) { File[] l = f.listFiles(); if (l != null) for (File x : l) wipe(x); f.delete(); }
    static String sha(byte[] data) throws IOException {
        try { StringBuilder s = new StringBuilder(); for (byte b : MessageDigest.getInstance("SHA-256").digest(data)) s.append(String.format("%02x", b)); return s.toString(); } catch (java.security.NoSuchAlgorithmException e) { throw new IOException(e); }
    }
}
