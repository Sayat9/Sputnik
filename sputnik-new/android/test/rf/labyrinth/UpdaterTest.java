package rf.labyrinth;

import java.io.*;
import java.nio.file.*;

// Проверка обновления на компьютере, с настоящим скачиванием: android/test.sh
public class UpdaterTest {
    static void ok(boolean b, String what) { if (!b) throw new AssertionError(what); System.out.println("ok " + what); }
    public static void main(String[] a) throws Exception {
        Path www = Paths.get(a[0]), baked = Files.createTempDirectory("baked"), dir = Files.createTempDirectory("files");
        // «Вшитая» версия: та же игра, но с номером 1 и чуть другим app.js — как будто она старая.
        String man = new String(Files.readAllBytes(www.resolve("version.txt")), "UTF-8"); Updater.Manifest head = Updater.parse(man.getBytes("UTF-8"));
        for (String f : head.files.keySet()) { Files.createDirectories(baked.resolve(f).getParent()); Files.copy(www.resolve(f), baked.resolve(f)); }
        byte[] stale = "// старая".getBytes("UTF-8"); Files.write(baked.resolve("js/app.js"), stale);
        Files.write(baked.resolve("version.txt"), man.replaceFirst("version=\\d+", "version=1").replace(head.files.get("js/app.js"), Updater.sha(stale)).getBytes("UTF-8"));
        Updater.Baked b = p -> new FileInputStream(baked.resolve(p).toFile());

        Updater u = new Updater(dir.toFile(), b); ok(u.current().version == 1, "стоит старая версия");
        Updater.Manifest m = u.look(); ok(m != null && m.version == head.version, "новая версия найдена: " + (m == null ? "нет" : m.version + ", " + m.notes));
        Updater.Manifest bad = u.look(); bad.files.put("js/map.js", Updater.sha(stale));
        try { u.install(bad, p -> { }); ok(false, "порченый файл принят"); } catch (IOException e) { ok(u.current().version == 1 && Updater.read(u.open("js/app.js")).length == stale.length, "порченый файл отклонён, игра цела"); }
        int[] last = {0}; u.install(m, p -> last[0] = p); ok(last[0] == 100 && u.current().version == head.version, "обновлено");
        for (String f : m.files.keySet()) if (!Updater.sha(Updater.read(u.open(f))).equals(m.files.get(f))) throw new AssertionError(f);
        ok(u.look() == null, "все файлы на месте, новее ничего нет");
        u.started(); ok(new Updater(dir.toFile(), b).current().version == head.version, "после перезапуска версия новая");
        new File(dir.toFile(), "trial").createNewFile(); ok(new Updater(dir.toFile(), b).current().version == 1, "неудачный запуск возвращает вшитую версию");
        try { u.open("../x"); ok(false, "чужой путь"); } catch (IOException e) { ok(true, "чужой путь закрыт"); }
    }
}
