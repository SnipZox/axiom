using System.Text.Json;
using LibreHardwareMonitor.Hardware;

Console.OutputEncoding = System.Text.Encoding.UTF8;
var pc = new Computer { IsCpuEnabled = true, IsGpuEnabled = true, IsMotherboardEnabled = true, IsControllerEnabled = true, IsStorageEnabled = true };
pc.Open();
var lines = new List<string>(); float? temp = null, load = null;
void Visit(IHardware h)
{
    h.Update();
    var gpu = h.HardwareType is HardwareType.GpuNvidia or HardwareType.GpuAmd or HardwareType.GpuIntel;
    foreach (var s in h.Sensors)
    {
        if (s.Value is not { } v || s.Name.Contains("Distance") || s.Name.Contains("Limit") || s.Name.Contains("Critical") || s.Name.Contains("Warning")) continue;
        if (s.SensorType == SensorType.Temperature && v > 0) { lines.Add($"{h.Name} : {s.Name} {v:0} °C"); if (gpu) temp = Math.Max(temp ?? 0, v); }
        else if (s.SensorType == SensorType.Fan) lines.Add($"{h.Name} : {s.Name} {v:0} tr/min");
        else if (gpu && s.SensorType == SensorType.Load && s.Name is "GPU Core" or "D3D 3D") { lines.Add($"{h.Name} : {s.Name} {v:0} %"); load = Math.Max(load ?? 0, v); }
    }
    foreach (var sub in h.SubHardware) Visit(sub);
}
// S'arrête quand Axiome se ferme (son entrée standard est alors coupée).
_ = Task.Run(() => { while (Console.In.Read() >= 0) { } Environment.Exit(0); });
while (true)
{
    lines.Clear(); temp = null; load = null;
    foreach (var h in pc.Hardware) Visit(h);
    Console.WriteLine(JsonSerializer.Serialize(new { lines, temp, load }));
    Thread.Sleep(5000);
}
