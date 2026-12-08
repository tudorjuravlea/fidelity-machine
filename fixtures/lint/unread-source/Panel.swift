// lint-negative: unread-source. A native view in a file type no section of the lint reads.
// Its colour is never judged; the row that names this file is the only finding.
import SwiftUI

struct Panel: View {
    var body: some View {
        Text("Scheduled").foregroundColor(Color(red: 0.05, green: 0.35, blue: 0.21))
    }
}
