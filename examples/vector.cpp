#include <algorithm>
#include <cstdio>
#include <string>
#include <vector>

int main() {
    std::vector<int> scores = {42, 17, 85, 63};
    std::string label = "Scores";
    scores.push_back(29);
    std::sort(scores.begin(), scores.end());
    int* top = &scores.back();
    label += " sorted";
    std::printf("%s: highest = %d\n", label.c_str(), *top);
    return 0;
}
